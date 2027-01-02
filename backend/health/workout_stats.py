"""Calories, steps, distance and heart rate from the tracker during a workout begun in the app."""
from datetime import timedelta

import requests
from django.db.models import Q
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from .models import Workout
from .services import GOOGLE_API_BASE, heart_rate_readings
from .workouts import number

# A background sync skips numbers this new. Opening the workout always fetches them.
FRESH_FOR = timedelta(seconds=30)
# A watch can sync the last part of a workout a while after it ends.
KEEP_UPDATING = timedelta(hours=3)
TOTALS = {
    "steps": ("steps", "steps", "countSum", 1),
    "calories": ("active-energy-burned", "activeEnergyBurned", "kcalSum", 1),
    "distance": ("distance", "distance", "millimetersSum", 1_000_000),
}


def total_between(access_token, data_type, field, value_key, start, end):
    """Total of one data type between two times, or None without data."""
    seconds = max(1, int((end - start).total_seconds()) + 1)
    response = requests.post(
        f"{GOOGLE_API_BASE}/users/me/dataTypes/{data_type}/dataPoints:rollUp",
        headers={"Authorization": f"Bearer {access_token}", "Accept": "application/json"},
        json={"range": {"startTime": start.isoformat(), "endTime": end.isoformat()}, "windowSize": f"{seconds}s"},
        timeout=15,
    )
    response.raise_for_status()
    values = [number(point.get(field, {}).get(value_key)) for point in response.json().get("rollupDataPoints", [])]
    values = [value for value in values if value is not None]
    return sum(values) if values else None


def refresh_stats(workout, access_token):
    end = workout.ended_at or timezone.now()
    stats = {}
    for name, (data_type, field, value_key, divisor) in TOTALS.items():
        total = total_between(access_token, data_type, field, value_key, workout.started_at, end)
        stats[name] = round(total / divisor, 2) if total is not None else None
    readings = heart_rate_readings(access_token, workout.started_at, end, page_size=10000)
    save_stats(workout, stats, readings)


def save_stats(workout, totals, readings):
    """Save the totals along with a summary of the heart rate readings, a map of time to bpm."""
    stats = {**totals, "heart_rate": None}
    if readings:
        latest = max(readings)
        stats["heart_rate"] = {
            "latest": readings[latest], "latest_at": latest.isoformat(),
            "average": round(sum(readings.values()) / len(readings)), "max": max(readings.values()),
        }
    stats["updated_at"] = timezone.now().isoformat()
    workout.stats = stats
    # Only this field, and only for these times: the workout may have changed while the provider answered.
    Workout.objects.filter(pk=workout.pk, started_at=workout.started_at, ended_at=workout.ended_at).update(stats=stats)


def is_fresh(workout):
    updated = parse_datetime((workout.stats or {}).get("updated_at") or "")
    return updated is not None and timezone.now() - updated < FRESH_FOR


def refresh_recent_stats(user, access_token, refresh=None):
    """Update workouts in progress or just ended, from Google Health unless given another way to refresh one."""
    recent = Q(ended_at__isnull=True) | Q(ended_at__gte=timezone.now() - KEEP_UPDATING)
    for workout in Workout.objects.filter(recent, user=user):
        if not is_fresh(workout):
            (refresh or refresh_stats)(workout, access_token)
