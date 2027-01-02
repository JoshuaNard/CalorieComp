from datetime import timedelta
from django.utils.dateparse import parse_datetime
from hashlib import sha256
from io import BytesIO

from django.contrib.auth import get_user_model
from django.db import transaction
from django.http import HttpResponse
from django.utils import timezone
from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .competition import workspace_access_error
from .friendships import accepted_friends
from .models import HealthRecord, Workout, WorkoutCheckIn, WorkoutPushSubscription
from .workout_push import notify_checkin, public_key, valid_endpoint, valid_keys
from .workouts import number, workout_key, workout_results, workout_start

MAX_PHOTO_BYTES = 10 * 1024 * 1024
WORKOUT_TYPES = {
    "WORKOUT", "RUNNING", "WALKING", "BIKING", "STRENGTH_TRAINING", "AEROBIC_WORKOUT", "HIKING", "SWIMMING",
    "WEIGHTLIFTING", "BASKETBALL", "SOCCER", "TENNIS", "VOLLEYBALL", "GOLF", "YOGA", "PILATES", "HIIT", "DANCING",
    "ROWING", "ELLIPTICAL", "STAIRCLIMBER", "BOXING", "MARTIAL_ARTS",
}
MANUAL_LIMITS = {"minutes": 1440, "calories": 10000, "distance": 500}
MAX_CAPTION = 280


def has_results(results):
    return isinstance(results, dict) and any(value is not None for value in results.values())


def manual_results(checkin):
    results = {
        "minutes": checkin.manual_minutes,
        "calories": checkin.manual_calories,
        "distance": checkin.manual_distance,
    }
    return results if has_results(results) else None


def timed_results(checkin):
    workout = checkin.workout
    if workout is None or workout.ended_at is None:
        return None
    stats = workout.stats or {}
    return {"minutes": round(workout.minutes, 1), "calories": stats.get("calories"), "distance": stats.get("distance")}


def checkin_data(checkin, results=None, results_shared=True):
    """Serialize a check-in. A workout timed in the app keeps its own numbers, and synced results fill in the rest.

    Otherwise synced results win, and entered ones fill in until a sync arrives.
    """
    source = "synced" if has_results(results) else None
    timed = timed_results(checkin)
    if source and timed:
        results = {name: results[name] if timed[name] is None else timed[name] for name in timed}
    if source is None and results_shared:
        results = timed or manual_results(checkin)
        source = "manual" if results else None
    return {
        "id": checkin.pk, "username": checkin.user.username, "started_at": checkin.started_at,
        "date": timezone.localtime(checkin.started_at).date(), "type": checkin.exercise_type,
        "posted_at": checkin.posted_at, "captured_at": checkin.captured_at or checkin.posted_at,
        "linked_workout": checkin.provider_key is not None,
        "results": results if results_shared else None, "results_shared": results_shared,
        "results_source": source if results_shared else None, "caption": checkin.caption,
    }


def exercise_sessions(user_ids, start, end):
    """Yield (user_id, recorded_on, session) for stored exercise sessions."""
    records = HealthRecord.objects.filter(user_id__in=user_ids, data_type="exercise", recorded_on__range=(start, end))
    for record in records:
        sessions = record.value.get("sessions") if isinstance(record.value, dict) else None
        if not isinstance(sessions, list):
            continue
        for session in sessions:
            if isinstance(session, dict):
                yield record.user_id, record.recorded_on, session


def synced_results(checkins):
    """Map (user_id, provider_key) to synced workout results for linked check-ins."""
    wanted = {(item.user_id, item.provider_key) for item in checkins if item.provider_key}
    if not wanted:
        return {}
    linked = [item for item in checkins if item.provider_key]
    earliest = min(item.started_at.date() for item in linked) - timedelta(days=1)
    latest = max(item.started_at.date() for item in linked) + timedelta(days=1)
    results = {}
    for user_id, _, session in exercise_sessions({user_id for user_id, _ in wanted}, earliest, latest):
        key = (user_id, workout_key(workout_start(session)))
        if key in wanted:
            results[key] = workout_results(session)
    return results


def exercise_type_of(session):
    value = session.get("exerciseType")
    return value[:80] if isinstance(value, str) and not value.endswith("UNSPECIFIED") else "WORKOUT"


def recent_workouts(user):
    """Synced workouts from the last two days that no check-in has claimed yet."""
    end = timezone.localdate()
    used = set(WorkoutCheckIn.objects.filter(user=user, provider_key__isnull=False).values_list("provider_key", flat=True))
    workouts = []
    for _, _, session in exercise_sessions([user.pk], end - timedelta(days=2), end):
        started = workout_start(session)
        key = workout_key(started)
        if key is None or key in used:
            continue
        used.add(key)
        workouts.append({"key": key, "started_at": started, "type": exercise_type_of(session), **workout_results(session)})
    workouts.sort(key=lambda item: item["started_at"], reverse=True)
    return workouts[:10]


def parse_manual(data):
    values = {}
    for field, limit in MANUAL_LIMITS.items():
        raw = data.get(field)
        if raw in (None, ""):
            values[field] = None
            continue
        value = number(raw)
        if value is None or value > limit:
            raise ValueError(f"Enter a {field} value between 0 and {limit:,}.")
        values[field] = round(value, 2)
    caption = data.get("caption", "")
    if not isinstance(caption, str) or len(caption.strip()) > MAX_CAPTION:
        raise ValueError(f"Keep your description under {MAX_CAPTION} characters.")
    return values, caption.strip()


CAPTURE_WINDOW = timedelta(days=2)
CLOCK_SKEW = timedelta(minutes=5)
# A synced workout starting this close to a check-in is the same workout.
MATCH_WINDOW = timedelta(minutes=20)


def capture_time(raw, now):
    """When the photo was taken, if the device gave a believable time; otherwise now."""
    taken = parse_datetime(raw) if isinstance(raw, str) else None
    if taken is None:
        return now
    if timezone.is_naive(taken):
        taken = timezone.make_aware(taken)
    return taken if now - CAPTURE_WINDOW <= taken <= now + CLOCK_SKEW else now


def pending_checkins(user):
    """Check-ins waiting for photos. A workout begun in the app has them already and posts itself."""
    return WorkoutCheckIn.objects.filter(
        user=user, workout__isnull=True, posted_at__isnull=True, dismissed_at__isnull=True,
        started_at__gte=timezone.now() - timedelta(hours=4),
    )


@transaction.atomic
def prompt_for_synced_workout(user, workout):
    if not isinstance(workout, dict):
        return
    started = workout_start(workout)
    now = timezone.now()
    if started is None or started > now:
        return
    provider_key = workout_key(started)
    workout_type = exercise_type_of(workout)
    get_user_model().objects.select_for_update().get(pk=user.pk)
    existing = WorkoutCheckIn.objects.filter(user=user, provider_key=provider_key).first()
    if existing:
        # A type the user chose when beginning the workout stands.
        if existing.exercise_type != workout_type and workout_type != "WORKOUT" and existing.workout_id is None:
            existing.exercise_type = workout_type
            existing.save(update_fields=["exercise_type"])
        return
    candidates = list(WorkoutCheckIn.objects.filter(
        user=user, provider_key__isnull=True,
        started_at__range=(started - MATCH_WINDOW, started + MATCH_WINDOW),
    ))
    if candidates:
        manual = min(candidates, key=lambda item: abs(item.started_at - started))
        manual.provider_key = provider_key
        if workout_type != "WORKOUT" and manual.workout_id is None:
            manual.exercise_type = workout_type
        manual.save(update_fields=["provider_key", "exercise_type"])
        return
    if started < now - timedelta(hours=2):
        return
    checkin = WorkoutCheckIn.objects.create(user=user, started_at=started, provider_key=provider_key, exercise_type=workout_type)
    transaction.on_commit(lambda: notify_checkin(user.pk, checkin.pk))


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
@transaction.atomic
def checkins(request):
    error = workspace_access_error(request.user)
    if error:
        return Response({"error": error}, status=403)
    user = request.user
    if request.method == "POST":
        get_user_model().objects.select_for_update().get(pk=user.pk)
        current = pending_checkins(user).first()
        if current is None:
            current = WorkoutCheckIn.objects.create(user=user, started_at=timezone.now())
            transaction.on_commit(lambda: notify_checkin(user.pk, current.pk))
        results = synced_results([current])
        return Response(checkin_data(current, results.get((user.pk, current.provider_key))), status=201)
    pending = list(pending_checkins(user).select_related("user").defer("front_photo", "rear_photo"))
    results = synced_results(pending)
    return Response({
        "workout_in_progress": Workout.objects.filter(user=user, ended_at__isnull=True).exists(),
        "pending": [checkin_data(item, results.get((user.pk, item.provider_key))) for item in pending],
        "recent_workouts": recent_workouts(user),
    })


def normalize_photo(upload):
    if not upload or upload.size > MAX_PHOTO_BYTES:
        raise ValueError("Each photo must be smaller than 10 MB.")
    try:
        with Image.open(upload) as image:
            if image.width * image.height > 25_000_000:
                raise ValueError("The photo resolution is too large.")
            image = ImageOps.exif_transpose(image)
            image.thumbnail((1280, 1280))
            output = BytesIO()
            image.convert("RGB").save(output, format="JPEG", quality=82, optimize=True)
            return output.getvalue()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ValueError("Choose a valid image for each camera.") from exc


@api_view(["POST", "DELETE"])
@permission_classes([IsAuthenticated])
@transaction.atomic
def checkin_detail(request, checkin_id):
    checkin = WorkoutCheckIn.objects.select_for_update().filter(user=request.user, pk=checkin_id).first()
    if checkin is None:
        return Response({"error": "Check-in not found."}, status=404)
    if request.method == "DELETE":
        # Keep the provider identifier so the same workout does not prompt again.
        checkin.front_photo = None
        checkin.rear_photo = None
        checkin.posted_at = None
        checkin.dismissed_at = timezone.now()
        checkin.save(update_fields=["front_photo", "rear_photo", "posted_at", "dismissed_at"])
        return Response(status=204)
    if checkin.dismissed_at is not None:
        return Response({"error": "This check-in was dismissed."}, status=409)
    if checkin.posted_at is not None:
        return Response(checkin_data(checkin))
    try:
        front = normalize_photo(request.FILES.get("front"))
        rear = normalize_photo(request.FILES.get("rear"))
    except ValueError as exc:
        return Response({"error": str(exc)}, status=400)
    try:
        manual, caption = parse_manual(request.data)
    except ValueError as exc:
        return Response({"error": str(exc)}, status=400)
    selected_key = request.data.get("workout_key") or None
    if checkin.provider_key is None and selected_key is not None:
        workout = next((item for item in recent_workouts(request.user) if item["key"] == selected_key), None)
        if workout is None:
            return Response({"error": "That workout is no longer available to attach."}, status=400)
        checkin.provider_key = workout["key"]
        checkin.exercise_type = workout["type"]
    elif checkin.provider_key is None:
        exercise_type = request.data.get("exercise_type", "WORKOUT")
        if not isinstance(exercise_type, str) or exercise_type not in WORKOUT_TYPES:
            return Response({"error": "Choose a valid workout type."}, status=400)
        checkin.exercise_type = exercise_type
    checkin.manual_minutes = manual["minutes"]
    checkin.manual_calories = manual["calories"]
    checkin.manual_distance = manual["distance"]
    checkin.caption = caption
    checkin.share_results = True
    checkin.front_photo = front
    checkin.rear_photo = rear
    checkin.posted_at = timezone.now()
    checkin.captured_at = min(capture_time(request.data.get("captured_at"), checkin.posted_at), checkin.posted_at)
    checkin.save(update_fields=[
        "front_photo", "rear_photo", "posted_at", "captured_at", "exercise_type", "share_results", "provider_key",
        "caption", "manual_minutes", "manual_calories", "manual_distance",
    ])
    results = synced_results([checkin])
    return Response(checkin_data(checkin, results.get((checkin.user_id, checkin.provider_key))))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def checkin_photo(request, checkin_id, side):
    if side not in ("front", "rear"):
        return Response(status=404)
    checkin = WorkoutCheckIn.objects.filter(pk=checkin_id, posted_at__isnull=False).first()
    if checkin is None or (checkin.user_id != request.user.pk and checkin.user_id not in accepted_friends(request.user)):
        return Response(status=404)
    photo = checkin.front_photo if side == "front" else checkin.rear_photo
    if photo is None:
        return Response(status=404)
    response = HttpResponse(bytes(photo), content_type="image/jpeg")
    response["Cache-Control"] = "private, no-store"
    return response


@api_view(["GET", "POST", "DELETE"])
@permission_classes([IsAuthenticated])
def workout_notifications(request):
    if request.method == "GET":
        try:
            key = public_key()
        except (ValueError, TypeError):
            key = None
        endpoint_hash = request.query_params.get("endpoint_hash")
        subscribed = bool(endpoint_hash and any(
            sha256(endpoint.encode()).hexdigest() == endpoint_hash
            for endpoint in WorkoutPushSubscription.objects.filter(user=request.user).values_list("endpoint", flat=True)
        ))
        return Response({"public_key": key, "subscribed": subscribed})
    endpoint = request.data.get("endpoint")
    if not valid_endpoint(endpoint):
        return Response({"error": "Invalid push notification endpoint."}, status=400)
    if request.method == "DELETE":
        WorkoutPushSubscription.objects.filter(user=request.user, endpoint=endpoint).delete()
        return Response(status=204)
    keys = request.data.get("keys")
    if not isinstance(keys, dict) or not valid_keys(keys.get("p256dh"), keys.get("auth")):
        return Response({"error": "Invalid push notification keys."}, status=400)
    try:
        key = public_key()
    except (ValueError, TypeError):
        key = None
    if key is None:
        return Response({"error": "Workout notifications are not configured."}, status=503)
    WorkoutPushSubscription.objects.update_or_create(endpoint=endpoint, defaults={
        "user": request.user, "p256dh": keys["p256dh"], "auth": keys["auth"],
    })
    return Response(status=201)
