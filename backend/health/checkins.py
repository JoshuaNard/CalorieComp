from datetime import timedelta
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
from .models import WorkoutCheckIn, WorkoutPushSubscription
from .workout_push import notify_checkin, public_key, valid_endpoint, valid_keys
from .workouts import workout_key, workout_start

MAX_PHOTO_BYTES = 10 * 1024 * 1024
WORKOUT_TYPES = {"WORKOUT", "RUNNING", "WALKING", "BIKING", "STRENGTH_TRAINING", "AEROBIC_WORKOUT", "HIKING", "SWIMMING"}


def checkin_data(checkin, results=None, results_shared=True):
    return {
        "id": checkin.pk, "username": checkin.user.username, "started_at": checkin.started_at,
        "date": timezone.localtime(checkin.started_at).date(), "type": checkin.exercise_type,
        "posted_at": checkin.posted_at, "linked_workout": checkin.provider_key is not None,
        "results": results, "results_shared": results_shared,
    }


def pending_checkins(user):
    return WorkoutCheckIn.objects.filter(
        user=user, posted_at__isnull=True, dismissed_at__isnull=True,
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
    workout_type = workout.get("exerciseType")
    workout_type = workout_type[:80] if isinstance(workout_type, str) and not workout_type.endswith("UNSPECIFIED") else "WORKOUT"
    get_user_model().objects.select_for_update().get(pk=user.pk)
    existing = WorkoutCheckIn.objects.filter(user=user, provider_key=provider_key).first()
    if existing:
        if existing.exercise_type != workout_type and workout_type != "WORKOUT":
            existing.exercise_type = workout_type
            existing.save(update_fields=["exercise_type"])
        return
    candidates = list(WorkoutCheckIn.objects.filter(
        user=user, provider_key__isnull=True,
        started_at__range=(started - timedelta(minutes=20), started + timedelta(minutes=20)),
    ))
    if candidates:
        manual = min(candidates, key=lambda item: abs(item.started_at - started))
        manual.provider_key = provider_key
        if workout_type != "WORKOUT":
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
        return Response(checkin_data(current), status=201)
    return Response({"pending": [checkin_data(item) for item in pending_checkins(user)]})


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
    exercise_type = request.data.get("exercise_type", "WORKOUT")
    if checkin.provider_key is None:
        if not isinstance(exercise_type, str) or exercise_type not in WORKOUT_TYPES:
            return Response({"error": "Choose a valid workout type."}, status=400)
        checkin.exercise_type = exercise_type
    checkin.share_results = True
    checkin.front_photo = front
    checkin.rear_photo = rear
    checkin.posted_at = timezone.now()
    checkin.save(update_fields=["front_photo", "rear_photo", "posted_at", "exercise_type", "share_results"])
    return Response(checkin_data(checkin))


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
