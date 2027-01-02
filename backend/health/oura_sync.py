"""Import Oura's daily activity, sleep, vitals and workouts, stored in the format Google Health uses so the rest of the app reads both."""
import logging
import re
from datetime import UTC, date, datetime, timedelta

import requests
from django.utils import timezone

from .models import HealthRecord, OuraConnection
from .oura import OuraReconnectRequired, access_token_for, mark_token_rejected

logger = logging.getLogger(__name__)

OURA_API_BASE = "https://api.ouraring.com/v2/usercollection"
SLEEP_STAGES = {"1": "DEEP", "2": "LIGHT", "3": "REM", "4": "AWAKE"}
STAGE_LENGTH = timedelta(minutes=5)
# Sleep the wearer deleted, or that Oura detected and they rejected.
IGNORED_SLEEP = {"deleted", "rest"}
SLEEP_DATA_TYPES = ["sleep", "daily-heart-rate-variability", "daily-resting-heart-rate", "daily-respiratory-rate"]
# Oura's names for activities the app already has another name for.
WORKOUT_NAMES = {"CYCLING": "BIKING", "OTHER": "WORKOUT", "": "WORKOUT"}


def read_all(token: str, name: str, params: dict) -> list[dict]:
    found = []
    while True:
        response = requests.get(
            f"{OURA_API_BASE}/{name}", headers={"Authorization": f"Bearer {token}"}, params=params, timeout=30,
        )
        response.raise_for_status()
        body = response.json()
        found.extend(body["data"])
        if not body.get("next_token"):
            return found
        params = {**params, "next_token": body["next_token"]}


def documents(token: str, name: str, start_day: date, end_day: date) -> list[dict]:
    """Every document for these days. Asks for a day either side, as Oura doesn't say if the range includes its ends."""
    found = read_all(token, name, {
        "start_date": (start_day - timedelta(days=1)).isoformat(),
        "end_date": (end_day + timedelta(days=1)).isoformat(),
    })
    return [item for item in found if start_day <= date.fromisoformat(item["day"]) <= end_day]


def optional_documents(token: str, name: str, start_day: date, end_day: date) -> list[dict]:
    """Like documents, but nothing if Oura refuses: the wearer may not have allowed it, and the rest still syncs."""
    try:
        return documents(token, name, start_day, end_day)
    except requests.HTTPError as exc:
        if exc.response.status_code not in (401, 403):
            logger.warning("Oura %s failed (HTTP %s)", name, exc.response.status_code)
        return []


def activity_values(activity: dict) -> dict[str, dict]:
    return {
        "steps": {"countSum": str(activity["steps"])},
        # Oura doesn't measure distance: this is how far walking would have burned the same energy.
        "distance": {"millimetersSum": str(activity["equivalent_walking_distance"] * 1000)},
        "active-energy-burned": {"kcalSum": activity["active_calories"]},
        "total-calories": {"kcalSum": activity["total_calories"]},
    }


def _offset(moment: datetime) -> str:
    return f"{int(moment.utcoffset().total_seconds())}s"


def _interval(start: datetime, end: datetime) -> dict:
    return {
        "startTime": start.isoformat(), "endTime": end.isoformat(),
        "startUtcOffset": _offset(start), "endUtcOffset": _offset(end),
    }


def _heart_rates(sleep: dict) -> list[tuple[datetime, float]]:
    samples = sleep.get("heart_rate")
    if not samples:
        return []
    start = datetime.fromisoformat(samples["timestamp"])
    return [
        (start + timedelta(seconds=samples["interval"] * index), bpm)
        for index, bpm in enumerate(samples["items"]) if bpm
    ]


def sleep_stages(sleep: dict, start: datetime, end: datetime) -> list[dict]:
    """Oura gives one digit for every five minutes; neighbouring periods of the same stage become one."""
    # The first matches what the Oura app shows, but Oura plans to remove it.
    phases = sleep.get("app_sleep_phase_5_min") or sleep.get("sleep_phase_5_min") or ""
    heart_rates = _heart_rates(sleep)
    stages = []
    first = 0
    for index in range(1, len(phases) + 1):
        if index < len(phases) and phases[index] == phases[first]:
            continue
        stage_start = start + STAGE_LENGTH * first
        stage_end = min(start + STAGE_LENGTH * index, end)
        if phases[first] in SLEEP_STAGES and stage_start < stage_end:
            stage = {"type": SLEEP_STAGES[phases[first]], **_interval(stage_start, stage_end)}
            readings = [bpm for moment, bpm in heart_rates if stage_start <= moment < stage_end]
            if readings:
                stage["averageHeartRate"] = round(sum(readings) / len(readings), 1)
                stage["heartRateSampleCount"] = len(readings)
            stages.append(stage)
        first = index
    return stages


def longest_first(sleeps: list[dict]) -> list[dict]:
    return sorted(sleeps, key=lambda sleep: sleep.get("total_sleep_duration") or 0, reverse=True)


def main_sleep_of(sleeps: list[dict]) -> dict | None:
    """The day's longest sleep that isn't a late nap."""
    return next((sleep for sleep in longest_first(sleeps) if sleep.get("type") != "late_nap"), None)


def overnight_vitals(sleeps: list[dict]) -> dict[str, dict]:
    sleep = main_sleep_of(sleeps) or {}
    vitals = {
        "daily-heart-rate-variability": ("averageHeartRateVariabilityMilliseconds", sleep.get("average_hrv")),
        # The lowest overnight, which is the closest Oura has to a daily resting heart rate.
        "daily-resting-heart-rate": ("beatsPerMinute", sleep.get("lowest_heart_rate")),
        "daily-respiratory-rate": ("breathsPerMinute", sleep.get("average_breath")),
    }
    return {data_type: {field: value} for data_type, (field, value) in vitals.items() if value}


def sleep_sessions(sleeps: list[dict]) -> list[dict]:
    """One day's sleep, longest first."""
    sleeps = longest_first(sleeps)
    main_sleep = main_sleep_of(sleeps)
    sessions = []
    for sleep in sleeps:
        start = datetime.fromisoformat(sleep["bedtime_start"])
        end = datetime.fromisoformat(sleep["bedtime_end"])
        main = sleep is main_sleep
        summary = {
            "minutesAsleep": sleep.get("total_sleep_duration"),
            "minutesAwake": sleep.get("awake_time"),
            "minutesInSleepPeriod": sleep.get("time_in_bed"),
        }
        stages = sleep_stages(sleep, start, end)
        sessions.append({
            "type": "STAGES" if stages else "CLASSIC",
            "interval": _interval(start, end),
            "metadata": {"mainSleep": main, "nap": not main and sleep.get("type") != "long_sleep"},
            "summary": {key: str(round(seconds / 60)) for key, seconds in summary.items() if seconds is not None},
            "stages": stages,
        })
    return sessions


def workout_session(workout: dict) -> dict:
    start = datetime.fromisoformat(workout["start_datetime"])
    end = datetime.fromisoformat(workout["end_datetime"])
    # "strengthTraining" and "strength_training" both become STRENGTH_TRAINING.
    words = re.sub(r"(?<=[a-z])(?=[A-Z])", "_", workout["activity"])
    name = re.sub(r"[^A-Z0-9]+", "_", words.upper()).strip("_")
    summary = {}
    if workout.get("calories") is not None:
        summary["caloriesKcal"] = workout["calories"]
    if workout.get("distance") is not None:
        summary["distanceMillimeters"] = round(workout["distance"] * 1000)
    return {
        "exerciseType": WORKOUT_NAMES.get(name, name),
        "activeDuration": f"{max(0, round((end - start).total_seconds()))}s",
        "metricsSummary": summary,
        "interval": _interval(start, end),
    }


def heart_rates_between(token: str, start: datetime, end: datetime) -> dict[datetime, int]:
    try:
        readings = read_all(token, "heartrate", {
            "start_datetime": start.astimezone(UTC).isoformat(), "end_datetime": end.astimezone(UTC).isoformat(),
        })
    except requests.HTTPError as exc:
        # Heart rate is a separate permission, and the rest works without it.
        if exc.response.status_code in (401, 403):
            return {}
        raise
    by_time = {datetime.fromisoformat(reading["timestamp"]): reading["bpm"] for reading in readings}
    return {moment: bpm for moment, bpm in by_time.items() if start <= moment <= end}


def refresh_oura_stats(workout, token: str) -> None:
    """Numbers for a workout timed in the app.

    Oura only has heart rate by the minute. Calories and distance come from the workouts it recorded during this
    one, and it has no steps for part of a day.
    """
    from .checkins import exercise_sessions
    from .timed_workouts import session_span
    from .workout_stats import save_stats
    from .workouts import workout_results

    end = workout.ended_at or timezone.now()
    totals = {"steps": None, "calories": None, "distance": None}
    days = workout.started_at.date() - timedelta(days=1), end.date() + timedelta(days=1)
    for _, _, session in exercise_sessions([workout.user_id], *days):
        span = session_span(session)
        if span is None or not workout.started_at <= span[0] + (span[1] - span[0]) / 2 <= end:
            continue
        results = workout_results(session)
        for name in ("calories", "distance"):
            if results[name] is not None:
                totals[name] = round((totals[name] or 0) + results[name], 2)
    save_stats(workout, totals, heart_rates_between(token, workout.started_at, end))


def sync_oura(user, start_day: date, end_day: date) -> int:
    from .services import catch_up_start, store_workouts
    from .workout_autoend import end_forgotten_workout
    from .workout_stats import refresh_recent_stats

    # Syncing a few days after a longer gap must not hide the days in between.
    leaves_no_gap = start_day <= catch_up_start(user, end_day)
    token = access_token_for(user)
    try:
        activities = documents(token, "daily_activity", start_day, end_day)
        sleeps = documents(token, "sleep", start_day, end_day)
        workouts = documents(token, "workout", start_day, end_day)
    except requests.HTTPError as exc:
        if exc.response.status_code == 403:
            raise ValueError("Oura refused access to your data. Check that your Oura Membership is active, then "
                             "reconnect Oura and allow every permission.") from exc
        if exc.response.status_code == 401 and mark_token_rejected(user, token):
            raise OuraReconnectRequired("Oura access was removed. Reconnect Oura and allow every permission.") from exc
        raise
    blood_oxygen = optional_documents(token, "daily_spo2", start_day, end_day)
    fitness = optional_documents(token, "vO2_max", start_day, end_day)

    values = {}
    for activity in activities:
        for data_type, value in activity_values(activity).items():
            values[data_type, date.fromisoformat(activity["day"])] = value
    sleeps_by_day = {}
    for sleep in sleeps:
        if sleep.get("type") not in IGNORED_SLEEP:
            sleeps_by_day.setdefault(date.fromisoformat(sleep["day"]), []).append(sleep)
    for day, day_sleeps in sleeps_by_day.items():
        values["sleep", day] = {"sessions": sleep_sessions(day_sleeps)}
        for data_type, value in overnight_vitals(day_sleeps).items():
            values[data_type, day] = value
    for item in blood_oxygen:
        average = (item.get("spo2_percentage") or {}).get("average")
        # Oura may report zero for a night it couldn't measure.
        if average:
            values["daily-oxygen-saturation", date.fromisoformat(item["day"])] = {"averagePercentage": average}
    for item in fitness:
        if item.get("vo2_max"):
            values["daily-vo2-max", date.fromisoformat(item["day"])] = {"vo2Max": item["vo2_max"]}

    for (data_type, day), value in values.items():
        HealthRecord.objects.update_or_create(
            user=user, data_type=data_type, recorded_on=day, defaults={"value": value, "source": "oura"},
        )
    # Sleep deleted in the Oura app since the last sync, along with the vitals measured during it.
    HealthRecord.objects.filter(
        user=user, data_type__in=SLEEP_DATA_TYPES, source="oura", recorded_on__range=(start_day, end_day),
    ).exclude(recorded_on__in=sleeps_by_day).delete()

    workouts_by_day = {start_day + timedelta(days=offset): [] for offset in range((end_day - start_day).days + 1)}
    for workout in sorted(workouts, key=lambda item: datetime.fromisoformat(item["start_datetime"])):
        workouts_by_day[date.fromisoformat(workout["day"])].append(workout_session(workout))
    stored = len(values) + store_workouts(user, workouts_by_day, "oura")

    if leaves_no_gap:
        connection = OuraConnection.objects.filter(user=user).first()
        if connection and (connection.synced_through is None or end_day > connection.synced_through):
            connection.synced_through = end_day
            # Only this field, so a token refreshed meanwhile is kept.
            connection.save(update_fields=["synced_through", "updated_at"])
    try:
        end_forgotten_workout(user)
        refresh_recent_stats(user, token, refresh_oura_stats)
    except Exception as exc:
        # The health data is already stored, and the next sync checks the workout again.
        logger.warning("Updating the timed workout failed (%s)", type(exc).__name__)
    return stored
