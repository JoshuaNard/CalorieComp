from __future__ import annotations

import base64
import hashlib
import logging
from bisect import bisect_left
from datetime import UTC, date, datetime, timedelta
from urllib.parse import urlencode

import requests
from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.utils import timezone
from google.auth.exceptions import RefreshError
from google_auth_oauthlib.flow import Flow

from .models import GoogleHealthConnection, HealthRecord, OuraConnection

logger = logging.getLogger(__name__)

GOOGLE_AUTH_URI = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token"
GOOGLE_API_BASE = "https://health.googleapis.com/v4"
GOOGLE_IDENTITY_ENDPOINT = f"{GOOGLE_API_BASE}/users/me/identity"


def requested_scopes() -> list[str]:
    return settings.GOOGLE_HEALTH_SCOPES


def oauth_client_config() -> dict:
    return {
        "web": {
            "client_id": settings.GOOGLE_HEALTH_CLIENT_ID,
            "client_secret": settings.GOOGLE_HEALTH_CLIENT_SECRET,
            "auth_uri": GOOGLE_AUTH_URI,
            "token_uri": GOOGLE_TOKEN_URI,
            "redirect_uris": [settings.GOOGLE_HEALTH_REDIRECT_URI],
        }
    }


def sign_in_scopes():
    return ["openid", "https://www.googleapis.com/auth/userinfo.email", *requested_scopes()]


def build_authorization_url(state: str, *, sign_in=False) -> str:
    params = {
        "client_id": settings.GOOGLE_HEALTH_CLIENT_ID,
        "redirect_uri": settings.GOOGLE_HEALTH_REDIRECT_URI,
        "response_type": "code",
        "scope": " ".join(sign_in_scopes() if sign_in else requested_scopes()),
        "state": state,
        "access_type": "offline",
        "include_granted_scopes": "true",
    }
    if sign_in:
        params["prompt"] = "consent"
        params.pop("include_granted_scopes")
    return f"{GOOGLE_AUTH_URI}?{urlencode(params)}"


class GoogleScopeDenied(ValueError):
    pass


def exchange_authorization_code(code: str, state: str, *, sign_in=False):
    scopes = sign_in_scopes() if sign_in else requested_scopes()
    flow = Flow.from_client_config(
        oauth_client_config(),
        scopes=scopes,
        state=state,
        redirect_uri=settings.GOOGLE_HEALTH_REDIRECT_URI,
    )
    try:
        flow.fetch_token(code=code, timeout=20)
    except Warning as exc:
        # OAuthlib also reports a scope change when Google adds a scope.
        if not hasattr(exc, "token") or not hasattr(exc, "new_scope"):
            raise
        if not set(scopes).issubset(exc.new_scope):
            raise GoogleScopeDenied("Google did not grant every requested permission") from exc
        flow.oauth2session.token = exc.token
    granted_scopes = flow.oauth2session.token.get("scope")
    if isinstance(granted_scopes, str):
        granted_scopes = granted_scopes.split()
    if granted_scopes is not None and not set(scopes).issubset(granted_scopes):
        raise GoogleScopeDenied("Google did not grant every requested permission")
    return flow.credentials


def google_sign_in_identity(credentials):
    from google.auth.transport.requests import Request
    from google.oauth2 import id_token

    if not credentials.id_token:
        raise ValueError("Google did not return an identity token")
    claims = id_token.verify_oauth2_token(credentials.id_token, Request(), settings.GOOGLE_HEALTH_CLIENT_ID)
    if not claims.get("sub") or claims.get("email_verified") is not True:
        raise ValueError("Google did not return a verified account")
    return claims


def _fernet() -> Fernet:
    configured_key = settings.GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY
    if configured_key:
        return Fernet(configured_key.encode("ascii"))
    digest = hashlib.sha256(settings.SECRET_KEY.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_token(token: str) -> str:
    return _fernet().encrypt(token.encode("utf-8")).decode("ascii")


def decrypt_token(token: str) -> str:
    try:
        return _fernet().decrypt(token.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError) as exc:
        raise ValueError("Stored token could not be decrypted") from exc


def _stored_expiry(expiry):
    if expiry is not None and timezone.is_naive(expiry):
        return expiry.replace(tzinfo=UTC)
    return expiry


def save_connection(user, credentials, identity: dict) -> GoogleHealthConnection:
    health_user_id = identity.get("healthUserId")
    if not health_user_id:
        raise ValueError("Google Health identity response did not include a health user ID")
    granted_scopes = getattr(credentials, "granted_scopes", None) or credentials.scopes or requested_scopes()
    scopes = [scope for scope in granted_scopes if scope in requested_scopes()]
    previous = GoogleHealthConnection.objects.filter(user=user).first()
    if previous is None and GoogleHealthConnection.objects.filter(health_user_id=health_user_id).exclude(user=user).exists():
        raise ValueError("This Google Health account is already linked to another CalorieComp account")
    if previous and previous.health_user_id != health_user_id:
        raise ValueError("Reconnect with the Google account already linked to this CalorieComp account")
    refresh_token = credentials.refresh_token or (
        decrypt_token(previous.refresh_token_encrypted)
        if previous and previous.refresh_token_encrypted
        else None
    )
    connection, _ = GoogleHealthConnection.objects.update_or_create(
        user=user,
        defaults={
            "health_user_id": health_user_id,
            "legacy_fitbit_user_id": identity.get("legacyUserId", ""),
            "access_token_encrypted": encrypt_token(credentials.token),
            "refresh_token_encrypted": encrypt_token(refresh_token)
            if refresh_token
            else "",
            "token_expiry": _stored_expiry(credentials.expiry),
            "granted_scopes": scopes,
        },
    )
    return connection


def identity_for_access_token(access_token: str) -> dict:
    response = requests.get(
        GOOGLE_IDENTITY_ENDPOINT,
        headers={"Authorization": f"Bearer {access_token}"},
        timeout=20,
    )
    response.raise_for_status()
    return response.json()


def authorized_credentials(connection: GoogleHealthConnection):
    from google.oauth2.credentials import Credentials
    from google.auth.transport.requests import Request

    expiry = connection.token_expiry
    if expiry is not None and timezone.is_aware(expiry):
        expiry = expiry.astimezone(UTC).replace(tzinfo=None)
    credentials = Credentials(
        token=decrypt_token(connection.access_token_encrypted),
        refresh_token=decrypt_token(connection.refresh_token_encrypted)
        if connection.refresh_token_encrypted
        else None,
        token_uri=GOOGLE_TOKEN_URI,
        client_id=settings.GOOGLE_HEALTH_CLIENT_ID,
        client_secret=settings.GOOGLE_HEALTH_CLIENT_SECRET,
        scopes=connection.granted_scopes,
        expiry=expiry,
    )
    if credentials.expired:
        if not credentials.refresh_token:
            raise ValueError("Google Health connection expired; reconnect the account")
        try:
            credentials.refresh(Request())
        except RefreshError as exc:
            if exc.retryable:
                raise
            raise ValueError("Google Health access expired. Reconnect your Google account.") from exc
        connection.access_token_encrypted = encrypt_token(credentials.token)
        connection.token_expiry = _stored_expiry(credentials.expiry)
        if credentials.refresh_token:
            connection.refresh_token_encrypted = encrypt_token(credentials.refresh_token)
        connection.save(
            update_fields=[
                "access_token_encrypted",
                "refresh_token_encrypted",
                "token_expiry",
                "updated_at",
            ]
        )
    return credentials


def civil_time(day: date) -> dict:
    return {
        "date": {"year": day.year, "month": day.month, "day": day.day},
        "time": {"hours": 0, "minutes": 0, "seconds": 0, "nanos": 0},
    }


def daily_rollup(access_token: str, data_type: str, start_day: date, end_day: date) -> list[dict]:
    parent = f"users/me/dataTypes/{data_type}"
    url = f"{GOOGLE_API_BASE}/{parent}/dataPoints:dailyRollUp"
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Accept": "application/json",
        "Content-Type": "application/json",
    }
    payload = {
            "range": {"start": civil_time(start_day), "end": civil_time(end_day + timedelta(days=1))},
            "windowSizeDays": 1,
            "dataSourceFamily": "users/me/dataSourceFamilies/all-sources",
    }
    points = []
    page_token = None
    while True:
        if page_token:
            payload["pageToken"] = page_token
        response = requests.post(url, headers=headers, json=payload, timeout=30)
        response.raise_for_status()
        body = response.json()
        points.extend(body.get("rollupDataPoints", []))
        page_token = body.get("nextPageToken")
        if not page_token:
            return points


def sleep_sessions(access_token: str, start_day: date, end_day: date) -> list[dict]:
    return health_sessions(access_token, "sleep", "civil_end_time", start_day, end_day)


def health_sessions(access_token: str, data_type: str, time_field: str, start_day: date, end_day: date) -> list[dict]:
    response_points = []
    page_token = None
    params = {
        "filter": (
            f'{data_type}.interval.{time_field} >= "{start_day.isoformat()}" AND '
            f'{data_type}.interval.{time_field} < "{(end_day + timedelta(days=1)).isoformat()}"'
        ),
        "pageSize": 25,
    }
    headers = {"Authorization": f"Bearer {access_token}", "Accept": "application/json"}
    url = f"{GOOGLE_API_BASE}/users/me/dataTypes/{data_type}/dataPoints:reconcile"
    while True:
        page_params = dict(params)
        if page_token:
            page_params["pageToken"] = page_token
        response = requests.get(url, headers=headers, params=page_params, timeout=30)
        response.raise_for_status()
        body = response.json()
        response_points.extend(body.get("dataPoints", []))
        page_token = body.get("nextPageToken")
        if not page_token:
            return response_points


def _timestamp(value):
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    return parsed if parsed.tzinfo is not None else None


def heart_rate_readings(access_token: str, start: datetime, end: datetime, *, page_size: int | None = None) -> dict[datetime, int] | None:
    """Heart rate by time from the user's wearables, or None if Google doesn't allow or offer it."""
    params = {
        "filter": (
            f'heart_rate.sample_time.physical_time >= "{start.isoformat()}" AND '
            f'heart_rate.sample_time.physical_time < "{end.isoformat()}"'
        ),
        "dataSourceFamily": "users/me/dataSourceFamilies/google-wearables",
    }
    if page_size:
        params["pageSize"] = page_size
    headers = {"Authorization": f"Bearer {access_token}", "Accept": "application/json"}
    url = f"{GOOGLE_API_BASE}/users/me/dataTypes/heart-rate/dataPoints"
    readings = {}
    while True:
        response = requests.get(url, headers=headers, params=params, timeout=30)
        if response.status_code in (403, 404):
            return None
        response.raise_for_status()
        body = response.json()
        for point in body.get("dataPoints", []):
            heart_rate = point.get("heartRate", {})
            timestamp = _timestamp(heart_rate.get("sampleTime", {}).get("physicalTime"))
            value = str(heart_rate.get("beatsPerMinute", ""))
            if timestamp is not None and start <= timestamp < end and value.isascii() and value.isdecimal():
                bpm = int(value)
                if 0 < bpm <= 300:
                    readings.setdefault(timestamp, set()).add(bpm)
        page_token = body.get("nextPageToken")
        if not page_token:
            break
        params = {**params, "pageToken": page_token}

    # Discard conflicting samples from the same instant rather than counting both.
    return {timestamp: next(iter(values)) for timestamp, values in readings.items() if len(values) == 1}


def _sleep_stage_heart_rate(access_token: str, session: dict) -> None:
    stages = session.get("stages")
    if not stages or session.get("metadata", {}).get("processed") is False:
        return
    interval = session.get("interval", {})
    start = _timestamp(interval.get("startTime"))
    end = _timestamp(interval.get("endTime"))
    if start is None or end is None or not timedelta(0) < end - start <= timedelta(days=1):
        return

    readings = heart_rate_readings(access_token, start, end)
    if readings is None:
        return
    times = sorted(readings)
    for stage in stages:
        stage_start = _timestamp(stage.get("startTime"))
        stage_end = _timestamp(stage.get("endTime"))
        if stage_start is None or stage_end is None or not start <= stage_start < stage_end <= end:
            continue
        sample_times = times[bisect_left(times, stage_start):bisect_left(times, stage_end)]
        if len(sample_times) < 2:
            continue
        # Require readings spanning at least half the period before calling it an average.
        if sample_times[-1] - sample_times[0] < (stage_end - stage_start) / 2:
            continue
        stage["averageHeartRate"] = round(sum(readings[time] for time in sample_times) / len(sample_times), 1)
        stage["heartRateSampleCount"] = len(sample_times)


def _date_from_rollup(point: dict) -> date | None:
    date_part = point.get("civilStartTime", {}).get("date", {})
    if not date_part:
        return None
    return date(date_part["year"], date_part["month"], date_part["day"])


def _date_from_sleep(point: dict) -> date | None:
    interval = point.get("sleep", point).get("interval", {})
    civil_date = interval.get("civilEndTime", {}).get("date", {})
    if civil_date:
        return date(civil_date["year"], civil_date["month"], civil_date["day"])
    end_time = interval.get("endTime")
    if end_time:
        return date.fromisoformat(end_time[:10])
    return None


def store_workouts(user, sessions_by_day: dict[date, list[dict]], source: str, *, record_empty_days=True) -> int:
    """Save each day's workouts and match them to check-ins, prompting for photos of a new one."""
    from .checkins import prompt_for_synced_workout

    # Someone who switched providers keeps the workouts the other one recorded.
    from_another_source = set(HealthRecord.objects.filter(
        user=user, data_type="exercise", recorded_on__in=sessions_by_day,
    ).exclude(source=source).values_list("recorded_on", flat=True))
    stored = 0
    for day, sessions in sessions_by_day.items():
        if not sessions and (not record_empty_days or day in from_another_source):
            continue
        HealthRecord.objects.update_or_create(
            user=user, data_type="exercise", recorded_on=day,
            defaults={"value": {"sessions": sessions}, "source": source},
        )
        for session in sessions:
            prompt_for_synced_workout(user, session)
        stored += 1
    return stored


def sync_exercise_sessions(user, access_token, start_day, end_day, *, record_empty_days=True):
    sessions_by_day = {
        start_day + timedelta(days=offset): []
        for offset in range((end_day - start_day).days + 1)
    }
    for point in health_sessions(access_token, "exercise", "civil_start_time", start_day, end_day):
        session = point.get("exercise")
        if not isinstance(session, dict):
            continue
        interval = session.get("interval", {})
        civil_date = interval.get("civilStartTime", {}).get("date")
        if civil_date:
            day = date(civil_date["year"], civil_date["month"], civil_date["day"])
        else:
            started = _timestamp(interval.get("startTime"))
            if started is None:
                continue
            offset = interval.get("startUtcOffset", "0s")
            try:
                day = (started + timedelta(seconds=float(offset.removesuffix("s")))).date()
            except (AttributeError, ValueError, OverflowError):
                continue
        if day in sessions_by_day:
            sessions_by_day[day].append(session)
    return store_workouts(user, sessions_by_day, "google_health", record_empty_days=record_empty_days)


# The longest gap a catch-up sync fills, so one sync after a long break can't run too long.
CATCH_UP_DAYS = 30
# Oura only uploads sleep when its app is opened, so a night can arrive days after the days around it were synced.
OURA_RECHECK_DAYS = 7


def catch_up_start(user, end_day: date) -> date:
    """The first day to sync so nothing since the last sync is missed: at least yesterday, at most 30 days."""
    earliest = end_day - timedelta(days=CATCH_UP_DAYS - 1)
    oura = OuraConnection.objects.filter(user=user).first()
    if oura:
        return max(earliest, min(oura.synced_through or earliest, end_day - timedelta(days=OURA_RECHECK_DAYS - 1)))
    connection = GoogleHealthConnection.objects.filter(user=user).first()
    last = connection.synced_through if connection else None
    if last is None:
        # Accounts synced before synced_through existed: their newest stored day is the best guess.
        # Workouts don't count, because the workout watcher stores them without a full sync.
        last = HealthRecord.objects.filter(user=user, source="google_health").exclude(
            data_type="exercise",
        ).order_by("-recorded_on").values_list("recorded_on", flat=True).first()
    return max(earliest, min(last or earliest, end_day - timedelta(days=1)))


def sync_daily_health(user, start_day: date, end_day: date) -> int:
    """Import these days from Oura if it's connected, and otherwise from Google Health."""
    from .oura_sync import sync_oura
    from .workout_autoend import end_forgotten_workout
    from .workout_stats import refresh_recent_stats

    if start_day > end_day:
        raise ValueError("start must be on or before end")
    if (end_day - start_day).days > 89:
        raise ValueError("A sync range cannot exceed 90 days")
    if OuraConnection.objects.filter(user=user).exists():
        return sync_oura(user, start_day, end_day)
    connection = GoogleHealthConnection.objects.in_use().filter(user=user).first()
    if connection is None:
        raise ValueError("No Google Health account is connected")

    # Syncing a few days after a longer gap must not hide the days in between.
    leaves_no_gap = start_day <= catch_up_start(user, end_day)
    credentials = authorized_credentials(connection)
    data_types = list(settings.GOOGLE_HEALTH_DATA_TYPES)
    if "active-energy-burned" in data_types and "total-calories" not in data_types:
        data_types.append("total-calories")
    if "active-energy-burned" in data_types and "exercise" not in data_types:
        data_types.append("exercise")
    stored = 0
    for data_type in data_types:
        if data_type == "exercise":
            stored += sync_exercise_sessions(user, credentials.token, start_day, end_day)
            continue
        if data_type == "sleep":
            sessions_by_day: dict[date, list[dict]] = {}
            for point in sleep_sessions(credentials.token, start_day, end_day):
                day = _date_from_sleep(point)
                session = point.get("sleep")
                if day is not None and session is not None:
                    sessions_by_day.setdefault(day, []).append(session)
            for day, sessions in sessions_by_day.items():
                main_session = next((session for session in sessions if session.get("metadata", {}).get("mainSleep")), None)
                if main_session is None:
                    main_session = max(
                        (session for session in sessions if not session.get("metadata", {}).get("nap")),
                        key=lambda session: float(session.get("summary", {}).get("minutesAsleep") or 0),
                        default=None,
                    )
                if main_session is not None:
                    _sleep_stage_heart_rate(credentials.token, main_session)
                HealthRecord.objects.update_or_create(
                    user=user,
                    data_type="sleep",
                    recorded_on=day,
                    defaults={"value": {"sessions": sessions}, "source": "google_health"},
                )
                stored += 1
            continue
        batch_size = 14 if data_type in {"total-calories", "heart-rate", "active-minutes", "calories-in-heart-rate-zone"} else 90
        for offset in range(0, (end_day - start_day).days + 1, batch_size):
            batch_start = start_day + timedelta(days=offset)
            batch_end = min(end_day, batch_start + timedelta(days=batch_size - 1))
            for point in daily_rollup(credentials.token, data_type, batch_start, batch_end):
                day = _date_from_rollup(point)
                value_key = _camel_case(data_type)
                value = point.get(value_key)
                if day is None or value is None:
                    continue
                HealthRecord.objects.update_or_create(
                    user=user,
                    data_type=data_type,
                    recorded_on=day,
                    defaults={"value": value, "source": "google_health"},
                )
                stored += 1
    if leaves_no_gap and (connection.synced_through is None or end_day > connection.synced_through):
        connection.synced_through = end_day
        connection.save(update_fields=["synced_through", "updated_at"])
    try:
        end_forgotten_workout(user, credentials.token)
        refresh_recent_stats(user, credentials.token)
    except Exception as exc:
        # The health data is already stored, and the next sync checks the workout again.
        logger.warning("Updating the timed workout failed (%s)", type(exc).__name__)
    return stored


def _camel_case(hyphenated: str) -> str:
    parts = hyphenated.split("-")
    return parts[0] + "".join(part.capitalize() for part in parts[1:])


def serialize_record(record: HealthRecord) -> dict:
    return {
        "date": record.recorded_on.isoformat(),
        "type": record.data_type,
        "value": record.value,
        "source": record.source,
    }
