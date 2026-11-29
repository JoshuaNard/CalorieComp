from __future__ import annotations

import base64
import hashlib
from datetime import date, timedelta
from urllib.parse import urlencode

import requests
from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from google_auth_oauthlib.flow import Flow

from .models import GoogleHealthConnection, HealthRecord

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


def build_authorization_url(state: str) -> str:
    params = {
        "client_id": settings.GOOGLE_HEALTH_CLIENT_ID,
        "redirect_uri": settings.GOOGLE_HEALTH_REDIRECT_URI,
        "response_type": "code",
        "scope": " ".join(requested_scopes()),
        "state": state,
        "access_type": "offline",
        "include_granted_scopes": "true",
    }
    return f"{GOOGLE_AUTH_URI}?{urlencode(params)}"


def exchange_authorization_code(code: str, state: str):
    flow = Flow.from_client_config(
        oauth_client_config(),
        scopes=requested_scopes(),
        state=state,
        redirect_uri=settings.GOOGLE_HEALTH_REDIRECT_URI,
    )
    flow.fetch_token(code=code)
    return flow.credentials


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
        raise ValueError("Stored Google Health token could not be decrypted") from exc


def save_connection(user, credentials, identity: dict) -> GoogleHealthConnection:
    health_user_id = identity.get("healthUserId") or identity.get("name", "").split("/")[-1]
    if not health_user_id:
        raise ValueError("Google Health identity response did not include a health user ID")
    scopes = list(credentials.scopes or requested_scopes())
    previous = GoogleHealthConnection.objects.filter(user=user).first()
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
            "token_expiry": credentials.expiry,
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

    credentials = Credentials(
        token=decrypt_token(connection.access_token_encrypted),
        refresh_token=decrypt_token(connection.refresh_token_encrypted)
        if connection.refresh_token_encrypted
        else None,
        token_uri=GOOGLE_TOKEN_URI,
        client_id=settings.GOOGLE_HEALTH_CLIENT_ID,
        client_secret=settings.GOOGLE_HEALTH_CLIENT_SECRET,
        scopes=connection.granted_scopes,
        expiry=connection.token_expiry,
    )
    if credentials.expired:
        if not credentials.refresh_token:
            raise ValueError("Google Health connection expired; reconnect the account")
        credentials.refresh(Request())
        connection.access_token_encrypted = encrypt_token(credentials.token)
        connection.token_expiry = credentials.expiry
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
    response_points = []
    page_token = None
    params = {
        "filter": (
            f'sleep.interval.civil_end_time >= "{start_day.isoformat()}" AND '
            f'sleep.interval.civil_end_time < "{(end_day + timedelta(days=1)).isoformat()}"'
        ),
        "pageSize": 25,
    }
    headers = {"Authorization": f"Bearer {access_token}", "Accept": "application/json"}
    url = f"{GOOGLE_API_BASE}/users/me/dataTypes/sleep/dataPoints:reconcile"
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


def sync_daily_health(user, start_day: date, end_day: date) -> int:
    if start_day > end_day:
        raise ValueError("start must be on or before end")
    if (end_day - start_day).days > 89:
        raise ValueError("A sync range cannot exceed 90 days")
    try:
        connection = user.google_health_connection
    except GoogleHealthConnection.DoesNotExist as exc:
        raise ValueError("No Google Health account is connected") from exc

    credentials = authorized_credentials(connection)
    data_types = settings.GOOGLE_HEALTH_DATA_TYPES
    stored = 0
    for data_type in data_types:
        if data_type == "sleep":
            sessions_by_day: dict[date, list[dict]] = {}
            for point in sleep_sessions(credentials.token, start_day, end_day):
                day = _date_from_sleep(point)
                session = point.get("sleep")
                if day is not None and session is not None:
                    sessions_by_day.setdefault(day, []).append(session)
            for day, sessions in sessions_by_day.items():
                HealthRecord.objects.update_or_create(
                    user=user,
                    data_type="sleep",
                    recorded_on=day,
                    defaults={"value": {"sessions": sessions}, "source": "google_health"},
                )
                stored += 1
            continue
        for point in daily_rollup(credentials.token, data_type, start_day, end_day):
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
