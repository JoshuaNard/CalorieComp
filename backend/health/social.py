from datetime import timedelta, datetime, time, UTC

from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .competition import GOAL_LIMITS, METRICS, metric_value, workspace_access_error
from .models import CompetitionPreferences, HealthRecord, WorkoutCheckIn
from .checkins import checkin_data
from .friendships import accepted_friends
from .workouts import workout_key, workout_results, workout_start


def checkin_posts(user_ids, start, result_sharing_ids):
    records = list(WorkoutCheckIn.objects.filter(
        user_id__in=user_ids, posted_at__date__gte=start, posted_at__isnull=False,
    ).select_related("user").defer("front_photo", "rear_photo").order_by("-posted_at")[:50])
    linked = {(item.user_id, item.provider_key) for item in records if item.provider_key}
    allowed = {
        (item.user_id, item.provider_key)
        for item in records if item.provider_key and (item.share_results or item.user_id in result_sharing_ids)
    }
    results = {}
    if allowed:
        visible = [item for item in records if (item.user_id, item.provider_key) in allowed]
        earliest = min(item.started_at.date() for item in visible) - timedelta(days=1)
        latest = max(item.started_at.date() for item in visible) + timedelta(days=1)
        workouts = HealthRecord.objects.filter(
            user_id__in={user_id for user_id, _ in allowed}, data_type="exercise",
            recorded_on__range=(earliest, latest),
        )
        for record in workouts:
            sessions = record.value.get("sessions") if isinstance(record.value, dict) else None
            if not isinstance(sessions, list):
                continue
            for session in sessions:
                if not isinstance(session, dict):
                    continue
                key = (record.user_id, workout_key(workout_start(session)))
                if key in allowed:
                    results[key] = workout_results(session)
    posts = [
        checkin_data(
            item,
            results=results.get((item.user_id, item.provider_key)),
            results_shared=item.share_results or item.user_id in result_sharing_ids,
        )
        for item in records
    ]
    return posts, linked


def workout_posts(records, usernames, linked_checkins):
    posts = []
    for record in records:
        sessions = record.value.get("sessions") if isinstance(record.value, dict) else None
        if not isinstance(sessions, list):
            continue
        for index, session in enumerate(sessions):
            if not isinstance(session, dict):
                continue
            started = workout_start(session)
            if (record.user_id, workout_key(started)) in linked_checkins:
                continue
            exercise_type = session.get("exerciseType")
            order = (started or datetime.combine(record.recorded_on, time.min, tzinfo=UTC), record.pk, index)
            posts.append((order, {
                "id": f"{record.pk}-{index}",
                "username": usernames[record.user_id],
                "date": record.recorded_on,
                "started_at": started,
                "type": exercise_type if isinstance(exercise_type, str) else "WORKOUT",
                **workout_results(session),
            }))
    posts.sort(key=lambda post: post[0], reverse=True)
    return [post for _, post in posts[:50]]


@api_view(["GET", "PATCH"])
@permission_classes([IsAuthenticated])
def friend_activity(request):
    error = workspace_access_error(request.user)
    if error:
        return Response({"error": error}, status=403)
    if request.method == "PATCH":
        sharing = request.data.get("share_activity")
        if type(sharing) is not bool:
            return Response({"error": "Choose whether to share your activity."}, status=400)
        CompetitionPreferences.objects.update_or_create(user=request.user, defaults={"share_activity": sharing})

    friends = accepted_friends(request.user)
    sharing_ids = set(CompetitionPreferences.objects.filter(
        user_id__in=friends, share_activity=True
    ).values_list("user_id", flat=True))
    own_sharing = CompetitionPreferences.objects.filter(user=request.user, share_activity=True).exists()
    end = timezone.localdate()
    start = end - timedelta(days=29)
    records = HealthRecord.objects.filter(
        user_id__in=sharing_ids, data_type="exercise", recorded_on__range=(start, end)
    )
    check_ins, linked = checkin_posts([request.user.pk, *friends], start, sharing_ids | {request.user.pk})
    return Response({
        "share_activity": own_sharing,
        "check_ins": check_ins,
        "friends": [
            {"username": friend.username, "sharing": friend.pk in sharing_ids}
            for friend in sorted(friends.values(), key=lambda user: user.username.casefold())
        ],
        "workouts": workout_posts(records, {user_id: friends[user_id].username for user_id in sharing_ids}, linked),
    })


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def friend_overview(request, username):
    error = workspace_access_error(request.user)
    if error:
        return Response({"error": error}, status=403)
    friend = next((friend for friend in accepted_friends(request.user).values() if friend.username == username), None)
    if friend is None:
        return Response({"error": "Friend not found."}, status=404)
    preferences = CompetitionPreferences.objects.filter(user=friend, share_activity=True).first()
    if preferences is None:
        return Response({"error": "This friend has not enabled activity sharing."}, status=403)

    end = timezone.localdate()
    start = end - timedelta(days=6)
    days = {
        start + timedelta(days=offset): {metric: None for metric in METRICS.values()}
        for offset in range(7)
    }
    totals = {metric: None for metric in METRICS.values()}
    records = HealthRecord.objects.filter(
        user=friend, data_type__in=METRICS, recorded_on__range=(start, end)
    )
    for record in records:
        metric = METRICS[record.data_type]
        value = metric_value(record)
        if value is not None:
            days[record.recorded_on][metric] = round(value, 2)
            totals[metric] = (totals[metric] or 0) + value

    workouts = HealthRecord.objects.filter(
        user=friend, data_type="exercise", recorded_on__range=(end - timedelta(days=29), end)
    )
    check_ins, linked = checkin_posts([friend.pk], end - timedelta(days=29), {friend.pk})
    return Response({
        "username": friend.username,
        "start": start,
        "end": end,
        "goals": {field: getattr(preferences, field) for field in GOAL_LIMITS},
        "totals": {metric: round(value, 2) if value is not None else None for metric, value in totals.items()},
        "days": [{"date": day, **values} for day, values in days.items()],
        "workouts": workout_posts(workouts, {friend.pk: friend.username}, linked),
        "check_ins": check_ins,
    })
