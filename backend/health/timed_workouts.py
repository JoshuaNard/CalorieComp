"""Competition minutes from workouts timed in the app, when the watch didn't record them."""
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


def timed_minutes(user_ids, start_day, end_day):
    """Map (user_id, day) to minutes of finished timed workouts that no synced workout overlaps.

    The watch's recording counts instead when there is one, so the same workout never counts twice.
    """
    first = timezone.make_aware(datetime.combine(start_day, time.min))
    last = timezone.make_aware(datetime.combine(end_day + timedelta(days=1), time.min))
    timed = list(Workout.objects.filter(
        user_id__in=user_ids, started_at__gte=first, started_at__lt=last, ended_at__isnull=False,
    ))
    if not timed:
        return {}
    spans = {}
    # Google files a workout under the wearer's local day, which can differ from the server's by one.
    records = HealthRecord.objects.filter(
        user_id__in={workout.user_id for workout in timed}, data_type="exercise",
        recorded_on__range=(start_day - timedelta(days=1), end_day + timedelta(days=1)),
    )
    for record in records:
        sessions = record.value.get("sessions") if isinstance(record.value, dict) else None
        for session in sessions if isinstance(sessions, list) else []:
            span = session_span(session) if isinstance(session, dict) else None
            if span:
                spans.setdefault(record.user_id, []).append(span)
    minutes = {}
    for workout in timed:
        if any(start < workout.ended_at and end > workout.started_at for start, end in spans.get(workout.user_id, [])):
            continue
        key = (workout.user_id, timezone.localtime(workout.started_at).date())
        minutes[key] = minutes.get(key, 0) + workout.minutes
    return minutes
