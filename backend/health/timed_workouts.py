"""Competition minutes from workouts timed in the app, which count instead of the tracker's recording of them."""
from datetime import datetime, time, timedelta

from django.utils import timezone

from .models import HealthRecord, Workout
from .workouts import workout_minutes, workout_start


def session_span(session):
    """When a synced workout started and ended, or None without a start time."""
    started = workout_start(session)
    if started is None:
        return None
    try:
        ended = datetime.fromisoformat(session["interval"].get("endTime", ""))
        if ended.tzinfo is not None and ended >= started:
            return started, ended
    except (ValueError, TypeError):
        pass
    return started, started + timedelta(minutes=workout_minutes(session) or 0)


def timed_minute_changes(user_ids, start_day, end_day):
    """Map (user_id, day) to what finished timed workouts change about the minutes counted from synced ones.

    Each adds its own minutes and takes away those of any synced workout it overlaps, so the same workout never
    counts twice. A tracker can catch only part of a workout, like the warm-up before a ring comes off to lift.
    """
    # A timed workout just outside these days can still overlap a synced one filed inside them.
    day = timedelta(days=1)
    first = timezone.make_aware(datetime.combine(start_day - day, time.min))
    last = timezone.make_aware(datetime.combine(end_day + 2 * day, time.min))
    timed = list(Workout.objects.filter(
        user_id__in=user_ids, started_at__gte=first, started_at__lt=last, ended_at__isnull=False,
    ))
    changes = {}
    for workout in timed:
        started_on = timezone.localtime(workout.started_at).date()
        if start_day <= started_on <= end_day:
            key = (workout.user_id, started_on)
            changes[key] = changes.get(key, 0) + workout.minutes
    records = HealthRecord.objects.filter(
        user_id__in={workout.user_id for workout in timed}, data_type="exercise", recorded_on__range=(start_day, end_day),
    )
    for record in records:
        sessions = record.value.get("sessions") if isinstance(record.value, dict) else None
        for session in sessions if isinstance(sessions, list) else []:
            span = session_span(session) if isinstance(session, dict) else None
            if span and any(
                workout.user_id == record.user_id and span[0] < workout.ended_at and span[1] > workout.started_at
                for workout in timed
            ):
                key = (record.user_id, record.recorded_on)
                changes[key] = changes.get(key, 0) - (workout_minutes(session) or 0)
    return changes
