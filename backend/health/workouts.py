from datetime import datetime, UTC
from hashlib import sha256
from math import isfinite


def number(value):
    if isinstance(value, bool):
        return None
    try:
        parsed = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return parsed if isfinite(parsed) and parsed >= 0 else None


def workout_minutes(session):
    duration = session.get("activeDuration")
    seconds = number(duration[:-1]) if isinstance(duration, str) and duration.endswith("s") else None
    return seconds / 60 if seconds is not None else None


def workout_start(session):
    interval = session.get("interval")
    if not isinstance(interval, dict):
        return None
    try:
        started = datetime.fromisoformat(interval.get("startTime", ""))
        return started.astimezone(UTC) if started.tzinfo is not None else None
    except (ValueError, TypeError):
        return None


def workout_key(started):
    return sha256(started.isoformat().encode()).hexdigest() if started is not None else None


def workout_results(session):
    summary = session.get("metricsSummary")
    if not isinstance(summary, dict):
        summary = {}
    duration = workout_minutes(session)
    distance = number(summary.get("distanceMillimeters"))
    return {
        "minutes": round(duration, 1) if duration is not None else None,
        "calories": number(summary.get("caloriesKcal")),
        "distance": round(distance / 1000000, 2) if distance is not None else None,
    }
