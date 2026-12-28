import logging
from datetime import timedelta
from time import monotonic

from django.conf import settings
from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import CompetitionPreferences, GoogleAccount, GoogleHealthConnection, HealthRecord, WorkoutCheckIn
from .friendships import accepted_friends
from .services import recently_synced, sync_daily_health
from .workouts import number, workout_minutes

logger = logging.getLogger(__name__)


GOAL_LIMITS = {
    "step_goal": 1000000,
    "calorie_goal": 100000,
    "workout_goal": 10080,
    "sleep_goal": 168,
    "distance_goal": 1000,
}
METRICS = {
    "steps": "steps",
    "active-energy-burned": "calories",
    "exercise": "workouts",
    "sleep": "sleep",
    "distance": "distance",
}

VIEW_SECTIONS = ["summary", "competitors", "feed", "highlights", "goals", "daily", "leaderboard"]
DEFAULT_VIEW = {"sections": VIEW_SECTIONS, "feed_scope": "friends", "metric": "overall"}


def competition_view(stored):
    view = {**DEFAULT_VIEW, **(stored if isinstance(stored, dict) else {})}
    return {key: view[key] for key in DEFAULT_VIEW}


def valid_view(view):
    if not isinstance(view, dict) or set(view) - set(DEFAULT_VIEW):
        return False
    sections = view.get("sections", DEFAULT_VIEW["sections"])
    return (
        isinstance(sections, list) and len(sections) == len(set(sections))
        and all(section in VIEW_SECTIONS for section in sections)
        and view.get("feed_scope", "friends") in ("friends", "competitors")
        and view.get("metric", "overall") in ("overall", *METRICS.values())
    )


def session_total(value, field, *, divisor=1):
    sessions = value.get("sessions")
    if not isinstance(sessions, list):
        return None
    readings = []
    for session in sessions:
        if not isinstance(session, dict):
            continue
        if field == "activeDuration":
            reading = workout_minutes(session)
        else:
            summary = session.get("summary")
            reading = number(summary.get(field)) if isinstance(summary, dict) else None
        if reading is not None:
            readings.append(reading)
    if readings or not sessions:
        return sum(readings) / divisor
    return None


def metric_value(record):
    value = record.value
    if not isinstance(value, dict):
        return None
    if record.data_type == "steps":
        return number(value.get("countSum", value.get("count")))
    if record.data_type == "active-energy-burned":
        return number(value.get("kcalSum", value.get("calories")))
    if record.data_type == "distance":
        distance = number(value.get("millimetersSum"))
        return distance / 1000000 if distance is not None else None
    if record.data_type == "exercise":
        return session_total(value, "activeDuration")
    if record.data_type == "sleep":
        return session_total(value, "minutesAsleep", divisor=60)
    return None


def workspace_access_error(user):
    if GoogleAccount.objects.filter(user=user, needs_username=True).exists():
        return "Complete your CalorieComp account first."
    linked = GoogleHealthConnection.objects.filter(user=user).exists()
    mock_data = settings.DEBUG and HealthRecord.objects.filter(user=user, source=HealthRecord.MOCK_SOURCE).exists()
    if not linked and not mock_data:
        return "Link Google Health before using CalorieComp."
    return None


@api_view(["GET", "PUT"])
@permission_classes([IsAuthenticated])
@transaction.atomic
def competition(request):
    error = workspace_access_error(request.user)
    if error:
        return Response({"error": error}, status=403)

    friends = {friend.username: friend for friend in accepted_friends(request.user).values()}

    preferences, _ = CompetitionPreferences.objects.select_for_update().get_or_create(user=request.user)
    if request.method == "PUT":
        selected = request.data.get("friends")
        sharing = request.data.get("share_progress")
        extended_sharing = request.data.get("share_extended_progress", preferences.share_extended_progress)
        if not isinstance(selected, list) or any(
            not isinstance(name, str) or name not in friends for name in selected
        ):
            return Response({"error": "Select accepted friends only."}, status=400)
        if type(sharing) is not bool or type(extended_sharing) is not bool:
            return Response({"error": "Choose whether to share progress."}, status=400)
        view = request.data.get("view", preferences.view)
        if view and not valid_view(view):
            return Response({"error": "Invalid competition layout."}, status=400)
        for field, limit in GOAL_LIMITS.items():
            goal = request.data.get(field, getattr(preferences, field))
            if type(goal) is not int or not 1 <= goal <= limit:
                return Response({"error": f"Enter a valid {field.replace('_', ' ')} between 1 and {limit:,}."}, status=400)
            setattr(preferences, field, goal)
        preferences.share_progress = sharing
        preferences.share_extended_progress = extended_sharing
        preferences.view = competition_view(view) if view else {}
        preferences.save(update_fields=[*GOAL_LIMITS, "share_progress", "share_extended_progress", "view"])
        preferences.friends.set([friends[name] for name in selected])

    selected_friends = list(preferences.friends.filter(pk__in=[friend.pk for friend in friends.values()]))
    sharing = {
        item.user_id: item
        for item in CompetitionPreferences.objects.filter(user__in=selected_friends)
    }
    visible_ids = {request.user.pk} | {
        user_id for user_id, item in sharing.items() if item.share_progress or item.share_extended_progress
    }
    end = timezone.localdate()
    start = end - timedelta(days=6)
    totals = {}
    daily = {}
    records = HealthRecord.objects.filter(
        user_id__in=visible_ids, data_type__in=METRICS, recorded_on__range=(start, end)
    )
    for record in records:
        metric = METRICS[record.data_type]
        if record.user_id != request.user.pk:
            permission = sharing[record.user_id]
            if not (permission.share_progress if metric == "steps" else permission.share_extended_progress):
                continue
        value = metric_value(record)
        if value is not None:
            key = (record.user_id, metric)
            totals[key] = totals.get(key, 0) + value
            day_key = (record.user_id, metric, record.recorded_on)
            daily[day_key] = daily.get(day_key, 0) + value

    participant_ids = [request.user.pk, *(user.pk for user in selected_friends)]
    checkin_counts = dict(WorkoutCheckIn.objects.filter(
        user_id__in=participant_ids, posted_at__isnull=False, posted_at__date__range=(start, end),
    ).values_list("user_id").annotate(count=Count("pk")))
    dates = [start + timedelta(days=offset) for offset in range(7)]

    participants = []
    for user in [request.user, *selected_friends]:
        own = user.pk == request.user.pk
        permission = sharing.get(user.pk)
        steps_shared = own or bool(permission and permission.share_progress)
        extended_shared = own or bool(permission and permission.share_extended_progress)
        participants.append({
            "username": user.username,
            "is_you": own,
            "sharing": steps_shared,
            "share_extended_progress": extended_shared,
            **{
                metric: round(totals[(user.pk, metric)], 2) if (user.pk, metric) in totals else None
                for metric in METRICS.values()
            },
            "check_ins": checkin_counts.get(user.pk, 0),
            "days": [
                {"date": day, **{
                    metric: round(daily[(user.pk, metric, day)], 2) if (user.pk, metric, day) in daily else None
                    for metric in METRICS.values()
                }}
                for day in dates
            ],
        })
    participants.sort(key=lambda participant: (
        participant["steps"] is None, -(participant["steps"] or 0), participant["username"]
    ))
    return Response({
        "friends": [friend.username for friend in selected_friends],
        **{field: getattr(preferences, field) for field in GOAL_LIMITS},
        "share_progress": preferences.share_progress,
        "share_extended_progress": preferences.share_extended_progress,
        "start": start,
        "end": end,
        "participants": participants,
        "view": competition_view(preferences.view),
    })


# Friends are synced one after another in the request, so stop starting new ones well before
# the server's request timeout. Anyone left over is synced on a later refresh.
FRIEND_SYNC_BUDGET_SECONDS = 60


def sharing_competitors(user):
    """Accepted friends the user competes with who share progress back and have Google Health linked."""
    friend_ids = [friend.pk for friend in accepted_friends(user).values()]
    preferences = CompetitionPreferences.objects.filter(user=user).first()
    if preferences is None:
        return []
    selected = preferences.friends.filter(pk__in=friend_ids, google_health_connection__isnull=False)
    sharing_ids = set(CompetitionPreferences.objects.filter(user__in=selected).filter(
        Q(share_progress=True) | Q(share_extended_progress=True),
    ).values_list("user_id", flat=True))
    return [friend for friend in selected.order_by("pk") if friend.pk in sharing_ids]


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def competition_sync(request):
    """Sync today and yesterday for the user and the competitors who share with them."""
    error = workspace_access_error(request.user)
    if error:
        return Response({"error": error}, status=403)
    end = timezone.localdate()
    start = end - timedelta(days=1)
    try:
        synced_records = sync_daily_health(request.user, start, end)
    except ValueError as exc:
        return Response({"error": str(exc)}, status=400)
    except Exception:
        logger.warning("Competition sync failed for the signed-in account", exc_info=True)
        return Response({"error": "The Google Health request failed. Check configuration and try again."}, status=502)

    started = monotonic()
    counts = {"friends_synced": 0, "friends_recent": 0, "friends_failed": 0, "friends_deferred": 0}
    for friend in sharing_competitors(request.user):
        if recently_synced(friend):
            counts["friends_recent"] += 1
        elif monotonic() - started > FRIEND_SYNC_BUDGET_SECONDS:
            counts["friends_deferred"] += 1
        else:
            try:
                sync_daily_health(friend, start, end)
                counts["friends_synced"] += 1
            except Exception as exc:
                counts["friends_failed"] += 1
                logger.warning("Competition sync failed for a competitor (%s)", type(exc).__name__)
    return Response({"synced_records": synced_records, **counts})
