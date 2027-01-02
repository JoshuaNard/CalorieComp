"""Ends a workout the user forgot to end, once their heart rate has been back near resting for a while."""
from datetime import datetime, timedelta

from django.db import transaction
from django.utils import timezone

from .dashboard import CATALOG, read_points
from .models import Workout
from .services import heart_rate_readings
from .workout_log import MAX_LENGTH, end, lock_user
from .workout_push import notify_workout_ended

MINUTE = timedelta(minutes=1)
# How long heart rate must stay near resting. Longer than a rest between sets.
QUIET_PERIOD = timedelta(minutes=20)
# Sitting or standing around keeps heart rate a little above the resting rate measured by the watch.
NEAR_RESTING = 20
# Heart rate must have been at least this far above resting first, so travelling to the gym doesn't count.
RAISED = 35
# A mild burst this short, like climbing stairs, doesn't restart the quiet period. A longer one, missing
# readings, or any real effort such as another set does.
MAX_INTERRUPTION = timedelta(minutes=3)
# Resting is expected during a pause, so only a pause this long means the workout was forgotten.
MAX_PAUSE = timedelta(hours=2)


def minute_averages(readings: dict[datetime, int]) -> list[tuple[datetime, float]]:
    minutes = {}
    for time, bpm in readings.items():
        minutes.setdefault(time.replace(second=0, microsecond=0), []).append(bpm)
    return [(minute, sum(values) / len(values)) for minute, values in sorted(minutes.items())]


def forgotten_end(readings: dict[datetime, int], resting: float, resumed_at: datetime | None = None) -> datetime | None:
    """When the workout really ended, or None if heart rate doesn't show that it has.

    The quiet period proves the workout is over, but heart rate takes a while to settle, so the end
    is the last minute it was still at least halfway between resting and the workout's peak.
    """
    minutes = minute_averages(readings)
    peak = 0
    quiet_start = last_quiet = None
    for index, (minute, bpm) in enumerate(minutes):
        if last_quiet and minute - last_quiet > MAX_INTERRUPTION:
            quiet_start = last_quiet = None
        if bpm > resting + NEAR_RESTING:
            peak = max(peak, bpm)
            if bpm >= (resting + peak) / 2:
                quiet_start = last_quiet = None
            continue
        if peak < resting + RAISED or (resumed_at and minute < resumed_at):
            continue
        quiet_start = quiet_start or minute
        last_quiet = minute
        if minute + MINUTE - quiet_start >= QUIET_PERIOD:
            halfway = (resting + peak) / 2
            # The peak itself qualifies, so there is always such a minute.
            ended = max(time for time, value in minutes[:index] if time < quiet_start and value >= halfway) + MINUTE
            return max(ended, resumed_at) if resumed_at else ended
    return None


def resting_heart_rate(access_token, today) -> int | None:
    """The newest daily resting heart rate from the last two weeks."""
    newest = None
    for point in read_points(access_token, CATALOG["daily-resting-heart-rate"], today - timedelta(days=13), today):
        value = point.get("dailyRestingHeartRate", {})
        part = value.get("date", {})
        bpm = str(value.get("beatsPerMinute", ""))
        if not bpm.isdecimal() or not 20 <= int(bpm) <= 150:
            continue
        day = (part.get("year", 0), part.get("month", 0), part.get("day", 0))
        if newest is None or day > newest[0]:
            newest = (day, int(bpm))
    return newest[1] if newest else None


def end_forgotten_workout(user, access_token=None) -> Workout | None:
    """End the user's workout in progress if heart rate shows it is over. Returns it if it ended.

    Without a Google access token only a long pause ends it: Oura's readings are too far apart to judge by.
    """
    workout = Workout.objects.filter(user=user, ended_at__isnull=True).first()
    now = timezone.now()
    if workout is None:
        return None
    if workout.paused_at:
        return save_end(workout, workout.paused_at) if now - workout.paused_at >= MAX_PAUSE else None
    if access_token is None:
        return None
    if now - (workout.resumed_at or workout.started_at) < QUIET_PERIOD:
        return None
    resting = resting_heart_rate(access_token, timezone.localdate())
    if resting is None:
        return None
    readings = heart_rate_readings(
        access_token, workout.started_at, min(now, workout.started_at + MAX_LENGTH), page_size=10000,
    )
    ended_at = forgotten_end(readings or {}, resting, workout.resumed_at)
    if ended_at is None or not workout.started_at < ended_at <= now:
        return None
    return save_end(workout, ended_at)


def save_end(workout, ended_at):
    with transaction.atomic():
        lock_user(workout.user)
        # Skip it if the user ended, paused, resumed or edited the workout while Google was answering.
        current = Workout.objects.filter(
            pk=workout.pk, ended_at__isnull=True, started_at=workout.started_at, resumed_at=workout.resumed_at,
            paused_at=workout.paused_at,
        ).first()
        if current is None:
            return None
        end(current, ended_at, Workout.EndedBy.HEART_RATE)
        transaction.on_commit(lambda: notify_workout_ended(current.user_id, current.pk))
    return current
