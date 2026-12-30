"""Workouts the user begins in the app: begin, end, resume, edit and delete."""
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .checkins import WORKOUT_TYPES
from .competition import workspace_access_error
from .models import Workout

MAX_LENGTH = timedelta(hours=24)
# Resuming counts the time since the workout ended, so only a recent one can be resumed.
RESUME_WINDOW = timedelta(hours=4)
RECENT_WORKOUTS = 10


def workout_data(workout):
    return {
        "id": workout.pk, "type": workout.exercise_type, "started_at": workout.started_at,
        "ended_at": workout.ended_at, "ended_by": workout.ended_by or None,
    }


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
    workout, created = Workout.objects.get_or_create(
        user=request.user, ended_at=None, defaults={"started_at": timezone.now(), "exercise_type": exercise_type},
    )
    return Response(workout_data(workout), status=201 if created else 200)


@api_view(["PATCH", "DELETE"])
@permission_classes([IsAuthenticated])
@transaction.atomic
def workout_detail(request, workout_id):
    """Correct a workout's type or times, or delete it. Setting an end time also ends one in progress."""
    workout = find_workout(request.user, workout_id)
    if workout is None:
        return not_found()
    if request.method == "DELETE":
        workout.delete()
        return Response(status=204)
    try:
        if "type" in request.data:
            workout.exercise_type = parse_type(request.data["type"])
        if "started_at" in request.data:
            workout.started_at = parse_time(request.data["started_at"])
        if "ended_at" in request.data:
            workout.ended_at = parse_time(request.data["ended_at"])
            workout.ended_by = Workout.EndedBy.USER
        now = timezone.now()
        end = workout.ended_at or now
        if workout.started_at > now or end > now:
            raise ValueError("A workout can't be in the future.")
        if end <= workout.started_at:
            raise ValueError("A workout must end after it starts.")
        if end - workout.started_at > MAX_LENGTH:
            raise ValueError("A workout can't be longer than 24 hours.")
    except ValueError as exc:
        return Response({"error": str(exc)}, status=400)
    workout.save()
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
        workout.ended_at = timezone.now()
        workout.ended_by = Workout.EndedBy.USER
        workout.save()
    return Response(workout_data(workout))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@transaction.atomic
def resume_workout(request, workout_id):
    """Carry on with the latest workout as if it had not ended."""
    workout = find_workout(request.user, workout_id)
    if workout is None:
        return not_found()
    if workout.ended_at is None:
        return Response(workout_data(workout))
    now = timezone.now()
    if Workout.objects.filter(user=request.user, started_at__gt=workout.started_at).exists():
        return Response({"error": "You've started another workout since this one."}, status=409)
    if now - workout.ended_at > RESUME_WINDOW:
        return Response({"error": "This workout ended too long ago to resume. Edit its end time instead."}, status=409)
    workout.ended_at = None
    workout.ended_by = ""
    workout.resumed_at = now
    workout.save()
    return Response(workout_data(workout))
