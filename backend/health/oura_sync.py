"""Import Oura's daily activity and sleep, stored in the format Google Health uses so the rest of the app reads both."""
from datetime import date, datetime, timedelta

import requests

from .models import HealthRecord, OuraConnection
from .oura import OuraReconnectRequired, access_token_for, mark_token_rejected

OURA_API_BASE = "https://api.ouraring.com/v2/usercollection"
SLEEP_STAGES = {"1": "DEEP", "2": "LIGHT", "3": "REM", "4": "AWAKE"}
STAGE_LENGTH = timedelta(minutes=5)
# Sleep the wearer deleted, or that Oura detected and they rejected.
IGNORED_SLEEP = {"deleted", "rest"}


def documents(token: str, name: str, start_day: date, end_day: date) -> list[dict]:
    """Every document for these days. Asks for a day either side, as Oura doesn't say if the range includes its ends."""
    params = {
        "start_date": (start_day - timedelta(days=1)).isoformat(),
        "end_date": (end_day + timedelta(days=1)).isoformat(),
    }
    found = []
    while True:
        response = requests.get(
            f"{OURA_API_BASE}/{name}", headers={"Authorization": f"Bearer {token}"}, params=params, timeout=30,
        )
        if response.status_code == 403:
            raise ValueError("Oura refused access to your data. Check that your Oura Membership is active, then "
                             "reconnect Oura and allow every permission.")
        response.raise_for_status()
        body = response.json()
        found.extend(item for item in body["data"] if start_day <= date.fromisoformat(item["day"]) <= end_day)
        if not body.get("next_token"):
            return found
        params["next_token"] = body["next_token"]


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


def sleep_sessions(sleeps: list[dict]) -> list[dict]:
    """One day's sleep, longest first. The longest that isn't a late nap is the main sleep."""
    sleeps = sorted(sleeps, key=lambda sleep: sleep.get("total_sleep_duration") or 0, reverse=True)
    main_sleep = next((sleep for sleep in sleeps if sleep.get("type") != "late_nap"), None)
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


def sync_oura(user, start_day: date, end_day: date) -> int:
    from .services import catch_up_start

    # Syncing a few days after a longer gap must not hide the days in between.
    leaves_no_gap = start_day <= catch_up_start(user, end_day)
    token = access_token_for(user)
    try:
        activities = documents(token, "daily_activity", start_day, end_day)
        sleeps = documents(token, "sleep", start_day, end_day)
    except requests.HTTPError as exc:
        if exc.response.status_code == 401 and mark_token_rejected(user, token):
            raise OuraReconnectRequired("Oura access was removed. Reconnect your Oura account.") from exc
        raise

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

    for (data_type, day), value in values.items():
        HealthRecord.objects.update_or_create(
            user=user, data_type=data_type, recorded_on=day, defaults={"value": value, "source": "oura"},
        )
    # Sleep deleted in the Oura app since the last sync.
    HealthRecord.objects.filter(
        user=user, data_type="sleep", source="oura", recorded_on__range=(start_day, end_day),
    ).exclude(recorded_on__in=sleeps_by_day).delete()

    if leaves_no_gap:
        connection = OuraConnection.objects.filter(user=user).first()
        if connection and (connection.synced_through is None or end_day > connection.synced_through):
            connection.synced_through = end_day
            # Only this field, so a token refreshed meanwhile is kept.
            connection.save(update_fields=["synced_through", "updated_at"])
    return len(values)
