"""Personal dashboard catalog and on-demand imports."""
from collections import defaultdict
from datetime import date, timedelta

import requests
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import DashboardPreferences, GoogleHealthConnection, HealthRecord
from .services import authorized_credentials, daily_rollup, _camel_case, _date_from_rollup, GOOGLE_API_BASE, serialize_record

CATALOG = {}
for category, scope, method, types in [
    ("Activity", "activity_and_fitness", "rollup", "steps distance active-energy-burned total-calories active-minutes active-zone-minutes altitude calories-in-heart-rate-zone floors run-vo2-max sedentary-period swim-lengths-data time-in-heart-rate-zone"),
    ("Activity", "activity_and_fitness", "interval", "activity-level exercise"),
    ("Fitness", "activity_and_fitness", "date", "daily-vo2-max"),
    ("Fitness", "activity_and_fitness", "sample", "vo2-max"),
    ("Vitals", "health_metrics_and_measurements", "rollup", "blood-glucose body-fat core-body-temperature heart-rate weight"),
    ("Vitals", "health_metrics_and_measurements", "date", "daily-heart-rate-variability daily-heart-rate-zones daily-oxygen-saturation daily-respiratory-rate daily-resting-heart-rate"),
    ("Vitals", "health_metrics_and_measurements", "sample", "heart-rate-variability height oxygen-saturation"),
    ("Sleep", "sleep", "sleep", "sleep"),
    ("Sleep", "sleep", "date", "daily-sleep-temperature-derivations"),
    ("Sleep", "sleep", "sample", "respiratory-rate-sleep-summary"),
    ("Nutrition", "nutrition", "rollup", "hydration-log nutrition-log"),
]:
    for metric in types.split():
        CATALOG[metric] = {"id": metric, "category": category, "scope": f"https://www.googleapis.com/auth/googlehealth.{scope}.readonly", "method": method}

DEFAULT_WIDGETS = [{"type": metric, "field": ""} for metric in ("steps", "active-energy-burned", "daily-resting-heart-rate", "daily-heart-rate-variability", "active-zone-minutes", "daily-oxygen-saturation")]
# Competition now lives only on its own tab, so the overview offers health sections only.
SECTIONS = ["health"]


@api_view(["GET", "PUT"])
@permission_classes([IsAuthenticated])
def dashboard_preferences(request):
    preferences = DashboardPreferences.objects.filter(user=request.user).first()
    if request.method == "PUT":
        widgets = request.data.get("widgets")
        sections = request.data.get("sections")
        if not isinstance(widgets, list) or len(widgets) > 80 or any(
            not isinstance(widget, dict) or not isinstance(widget.get("type"), str)
            or widget["type"] not in CATALOG or not isinstance(widget.get("field"), str)
            or len(widget["field"]) > 300 for widget in widgets
        ) or not isinstance(sections, list) or any(section not in SECTIONS for section in sections):
            return Response({"error": "Invalid dashboard configuration."}, status=400)
        preferences, _ = DashboardPreferences.objects.update_or_create(user=request.user, defaults={"widgets": widgets, "sections": sections})
    connection = GoogleHealthConnection.objects.in_use().filter(user=request.user).first()
    scopes = connection.granted_scopes if connection else []
    return Response({
        "widgets": preferences.widgets if preferences else DEFAULT_WIDGETS,
        "sections": [section for section in preferences.sections if section in SECTIONS] if preferences else SECTIONS,
        "catalog": [{**metric, "available": metric["scope"] in scopes} for metric in CATALOG.values()],
    })


def point_day(value, method):
    if method == "date":
        part = value.get("date", {})
    elif method == "sample":
        part = value.get("sampleTime", {}).get("civilTime", {}).get("date", {})
    else:
        part = value.get("interval", {}).get("civilEndTime" if method == "sleep" else "civilStartTime", {}).get("date", {})
    if isinstance(part, dict) and all(key in part for key in ("year", "month", "day")):
        return date(part["year"], part["month"], part["day"])
    return None


def read_points(token, metric, start, end):
    method = metric["method"]
    data_type = metric["id"]
    field = {"date": "date", "sample": "sample_time.civil_time", "interval": "interval.civil_start_time", "sleep": "interval.civil_end_time"}[method]
    prefix = f"{data_type.replace('-', '_')}.{field}"
    params = {"filter": f'{prefix} >= "{start}" AND {prefix} < "{end + timedelta(days=1)}"', "pageSize": 25}
    url = f"{GOOGLE_API_BASE}/users/me/dataTypes/{data_type}/dataPoints:reconcile"
    while True:
        response = requests.get(url, headers={"Authorization": f"Bearer {token}"}, params=params, timeout=30)
        response.raise_for_status()
        body = response.json()
        yield from body.get("dataPoints", [])
        if not body.get("nextPageToken"):
            break
        params["pageToken"] = body["nextPageToken"]


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def sync_metric(request):
    metric = CATALOG.get(str(request.data.get("type")))
    try:
        start = date.fromisoformat(request.data.get("start", ""))
        end = date.fromisoformat(request.data.get("end", ""))
    except (ValueError, TypeError):
        return Response({"error": "Invalid date range."}, status=400)
    if not metric or not 0 <= (end - start).days <= 13:
        return Response({"error": "Choose a supported metric and up to 14 days."}, status=400)
    connection = GoogleHealthConnection.objects.in_use().filter(user=request.user).first()
    if not connection or metric["scope"] not in connection.granted_scopes:
        return Response({"error": "Google Health permission required."}, status=403)
    data_type = metric["id"]
    key = _camel_case(data_type)
    grouped = defaultdict(list)
    try:
        token = authorized_credentials(connection).token
        if metric["method"] == "rollup":
            for point in daily_rollup(token, data_type, start, end):
                day = _date_from_rollup(point)
                if day and key in point:
                    grouped[day].append(point[key])
        else:
            for point in read_points(token, metric, start, end):
                value = point.get(key)
                if isinstance(value, dict):
                    day = point_day(value, metric["method"])
                    if day and start <= day <= end:
                        grouped[day].append(value)
    except (requests.RequestException, ValueError):
        return Response({"error": f"Google Health could not import {data_type.replace('-', ' ')}."}, status=502)
    records = []
    for day, values in grouped.items():
        if data_type in ("sleep", "exercise"):
            # Keep the richer existing session import, including sleep-stage heart rates.
            existing = HealthRecord.objects.filter(user=request.user, data_type=data_type, recorded_on=day).first()
            if existing:
                records.append(serialize_record(existing))
                continue
            value = {"sessions": values}
        else:
            value = values[0] if len(values) == 1 else {"samples": values}
        record, _ = HealthRecord.objects.update_or_create(user=request.user, data_type=data_type, recorded_on=day, defaults={"value": value, "source": "google_health"})
        records.append(serialize_record(record))
    return Response({"results": records})
