"""Workouts the user begins in the app: begin, pause, resume, end, edit and delete."""
import logging
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .checkins import MATCH_WINDOW, WORKOUT_TYPES, capture_time, normalize_photo, parse_manual
from .competition import workspace_access_error
from .models import GoogleHealthConnection, OuraConnection, Workout, WorkoutCheckIn
from .oura import access_token_for
from .oura_sync import refresh_oura_stats
from .services import authorized_credentials
from .workout_stats import refresh_stats

logger = logging.getLogger(__name__)

MAX_LENGTH = timedelta(hours=24)
# Resuming counts the time since the workout ended, so only a recent one can be resumed.
RESUME_WINDOW = timedelta(hours=4)
RECENT_WORKOUTS = 10


def workout_data(workout):
    return {
        "id": workout.pk, "type": workout.exercise_type, "started_at": workout.started_at,
        "ended_at": workout.ended_at, "ended_by": workout.ended_by or None,
        "paused_at": workout.paused_at, "paused_seconds": workout.paused_seconds, "stats": workout.stats,
    }


def finish_pause(workout, at):
    if workout.paused_at:
        workout.paused_seconds += max(0, (at - workout.paused_at).total_seconds())
        workout.paused_at = None


def end(workout, at, by):
    """End a workout and post it for friends."""
    finish_pause(workout, at)
    workout.ended_at = at
    workout.ended_by = by
    workout.save()
    WorkoutCheckIn.objects.filter(workout=workout, dismissed_at__isnull=True).update(posted_at=timezone.now())


def add_checkin(workout, data, files):
    """Keep the photos taken at the start; they are posted when the workout ends."""
    front, rear = normalize_photo(files.get("front")), normalize_photo(files.get("rear"))
    _, caption = parse_manual({"caption": data.get("caption", "")})
    # The watch may have reported this workout first and be waiting for its photos.
    checkin = WorkoutCheckIn.objects.filter(
        user=workout.user, workout__isnull=True, provider_key__isnull=False, posted_at__isnull=True, dismissed_at__isnull=True,
        started_at__gte=workout.started_at - MATCH_WINDOW,
    ).first() or WorkoutCheckIn(user=workout.user, started_at=workout.started_at)
    checkin.workout = workout
    checkin.exercise_type = workout.exercise_type
    checkin.front_photo, checkin.rear_photo, checkin.caption = front, rear, caption
    checkin.captured_at = min(capture_time(data.get("captured_at"), workout.started_at), workout.started_at)
    checkin.share_results = True
    checkin.save()


def lock_user(user):
    """Make changes to one user's workouts happen one at a time."""
    get_user_model().objects.select_for_update().get(pk=user.pk)


def find_workout(user, workout_id):
    lock_user(user)
    return Workout.objects.filter(user=user, pk=workout_id).first()


def not_found():
    return Response({"error": "Workout not found."}, status=404)


def parse_type(value):
    if not isinstance(value, str) or value not in WORKOUT_TYPES:
        raise ValueError("Choose a valid workout type.")
    return value


def parse_time(value):
    parsed = parse_datetime(value) if isinstance(value, str) else None
    if parsed is None or timezone.is_naive(parsed):
        raise ValueError("Enter a valid date and time.")
    return parsed


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
@transaction.atomic
def workouts(request):
    """List the workout in progress and recent ones, or begin a workout."""
    error = workspace_access_error(request.user)
    if error:
        return Response({"error": error}, status=403)
    if request.method == "GET":
        mine = Workout.objects.filter(user=request.user)
        active = mine.filter(ended_at__isnull=True).first()
        return Response({
            "active": workout_data(active) if active else None,
            "recent": [workout_data(item) for item in mine.filter(ended_at__isnull=False)[:RECENT_WORKOUTS]],
        })
    try:
        exercise_type = parse_type(request.data.get("type", "WORKOUT"))
    except ValueError as exc:
        return Response({"error": str(exc)}, status=400)
    lock_user(request.user)
    # A second tap, or a tap on another device, returns the workout already in progress.
    active = Workout.objects.filter(user=request.user, ended_at__isnull=True).first()
    if active:
        return Response(workout_data(active))
    workout = Workout(user=request.user, started_at=timezone.now(), exercise_type=exercise_type)
    try:
        with transaction.atomic():
            workout.save()
            add_checkin(workout, request.data, request.FILES)
    except ValueError as exc:
        return Response({"error": str(exc)}, status=400)
    return Response(workout_data(workout), status=201)


@api_view(["PATCH", "DELETE"])
@permission_classes([IsAuthenticated])
@transaction.atomic
def workout_detail(request, workout_id):
    """Correct a workout's type or times, or delete it. Setting an end time also ends one in progress."""
    workout = find_workout(request.user, workout_id)
    if workout is None:
        return not_found()
    if request.method == "DELETE":
        checkins = WorkoutCheckIn.objects.filter(workout=workout)
        checkins.filter(provider_key__isnull=True).delete()
        # One matched to the watch is dismissed instead, so the watch's workout doesn't ask for photos again.
        checkins.update(workout=None, posted_at=None, dismissed_at=timezone.now(), front_photo=None, rear_photo=None)
        workout.delete()
        return Response(status=204)
    was_active = workout.ended_at is None
    try:
        if "type" in request.data:
            workout.exercise_type = parse_type(request.data["type"])
        if "started_at" in request.data:
            workout.started_at = parse_time(request.data["started_at"])
        if "ended_at" in request.data:
            workout.ended_at = parse_time(request.data["ended_at"])
            workout.ended_by = Workout.EndedBy.USER
        now = timezone.now()
        ended = workout.ended_at or now
        if workout.started_at > now or ended > now:
            raise ValueError("A workout can't be in the future.")
        if ended <= workout.started_at:
            raise ValueError("A workout must end after it starts.")
        if workout.paused_seconds and (ended - workout.started_at).total_seconds() <= workout.paused_seconds:
            raise ValueError("A workout must be longer than its pauses.")
        if ended - workout.started_at > MAX_LENGTH:
            raise ValueError("A workout can't be longer than 24 hours.")
    except ValueError as exc:
        return Response({"error": str(exc)}, status=400)
    if was_active and workout.ended_at:
        end(workout, workout.ended_at, Workout.EndedBy.USER)
    else:
        if "started_at" in request.data or "ended_at" in request.data:
            workout.stats = None  # They covered the old times.
        workout.save()
        mine = WorkoutCheckIn.objects.filter(workout=workout)
        mine.update(exercise_type=workout.exercise_type)
        mine.filter(provider_key__isnull=True).update(started_at=workout.started_at)
    return Response(workout_data(workout))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@transaction.atomic
def end_workout(request, workout_id):
    workout = find_workout(request.user, workout_id)
    if workout is None:
        return not_found()
    # If it already ended, for example from heart rate a moment ago, that end time stands.
    if workout.ended_at is None:
        end(workout, timezone.now(), Workout.EndedBy.USER)
    return Response(workout_data(workout))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@transaction.atomic
def resume_workout(request, workout_id):
    """Carry on after a pause, or with the latest workout as if it had not ended. That takes its post back."""
    workout = find_workout(request.user, workout_id)
    if workout is None:
        return not_found()
    now = timezone.now()
    if workout.ended_at is None:
        if workout.paused_at:
            finish_pause(workout, now)
            workout.resumed_at = now
            workout.save()
        return Response(workout_data(workout))
    if Workout.objects.filter(user=request.user, started_at__gt=workout.started_at).exists():
        return Response({"error": "You've started another workout since this one."}, status=409)
    if now - workout.ended_at > RESUME_WINDOW:
        return Response({"error": "This workout ended too long ago to resume. Edit its end time instead."}, status=409)
    WorkoutCheckIn.objects.filter(workout=workout).update(posted_at=None)
    workout.ended_at = None
    workout.ended_by = ""
    workout.resumed_at = now
    workout.save()
    return Response(workout_data(workout))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@transaction.atomic
def pause_workout(request, workout_id):
    workout = find_workout(request.user, workout_id)
    if workout is None:
        return not_found()
    if workout.ended_at is not None:
        return Response({"error": "This workout has already ended."}, status=409)
    if workout.paused_at is None:
        workout.paused_at = timezone.now()
        workout.save()
    return Response(workout_data(workout))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def workout_stats(request, workout_id):
    """Fetch the latest numbers from the tracker. If its provider can't be reached, the last ones are returned, marked as such."""
    workout = Workout.objects.filter(user=request.user, pk=workout_id).first()
    if workout is None:
        return not_found()
    connection = GoogleHealthConnection.objects.in_use().filter(user=request.user).first()
    uses_oura = OuraConnection.objects.filter(user=request.user).exists()
    failed = False
    if connection or uses_oura:
        try:
            if uses_oura:
                refresh_oura_stats(workout, access_token_for(request.user))
            else:
                refresh_stats(workout, authorized_credentials(connection).token)
        except Exception as exc:
            failed = True
            logger.warning("Workout stats failed (%s)", type(exc).__name__)
    return Response({**workout_data(workout), "stats_failed": failed})
