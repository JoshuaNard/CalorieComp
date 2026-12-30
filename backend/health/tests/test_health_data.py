import hashlib
from datetime import date, timedelta
from types import SimpleNamespace
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlparse

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from ..models import Friendship, GoogleHealthConnection, HealthRecord, OAuthState

User = get_user_model()


class HealthDataApiTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="jordan", password="a-long-password")
        self.other = User.objects.create_user(username="maya", password="a-long-password")
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=self.user).key}")

    def test_sync_requires_authentication(self):
        self.client.credentials()
        response = self.client.post(reverse("google-health-sync"), {"start": "2026-01-01", "end": "2026-01-01"})
        self.assertEqual(response.status_code, 401)

    @patch("health.views.sync_daily_health", side_effect=RuntimeError("provider offline"))
    def test_sync_provider_failure_returns_gateway_error(self, sync):
        response = self.client.post(
            reverse("google-health-sync"),
            {"start": "2026-01-01", "end": "2026-01-01"},
            format="json",
        )
        self.assertEqual(response.status_code, 502)
        self.assertNotIn("provider offline", response.json()["error"])

    def test_sync_validates_dates(self):
        missing = self.client.post(reverse("google-health-sync"), {}, format="json")
        malformed = self.client.post(
            reverse("google-health-sync"), {"start": "yesterday", "end": "2026-01-01"}, format="json"
        )
        self.assertEqual(missing.status_code, 400)
        self.assertEqual(malformed.status_code, 400)

    @patch("health.views.sync_daily_health", return_value=4)
    def test_sync_invokes_service_and_returns_count(self, sync):
        response = self.client.post(
            reverse("google-health-sync"),
            {"start": "2026-01-01", "end": "2026-01-03"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["synced_records"], 4)
        sync.assert_called_once_with(self.user, date(2026, 1, 1), date(2026, 1, 3))

    @patch("health.views.sync_daily_health", return_value=4)
    def test_sync_without_a_start_catches_up_from_the_last_sync(self, sync):
        GoogleHealthConnection.objects.create(
            user=self.user, health_user_id="health-id", access_token_encrypted="unused", synced_through=date(2026, 1, 5),
        )
        response = self.client.post(reverse("google-health-sync"), {"end": "2026-01-09"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["start"], "2026-01-05")
        sync.assert_called_once_with(self.user, date(2026, 1, 5), date(2026, 1, 9))

    @patch("health.views.sync_daily_health", return_value=4)
    def test_older_installed_apps_can_still_sync_their_own_data(self, sync):
        today = timezone.localdate()
        GoogleHealthConnection.objects.create(
            user=self.user, health_user_id="health-id", access_token_encrypted="unused", synced_through=today,
        )
        response = self.client.post("/api/competition/sync/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {
            "synced_records": 4, "friends_synced": 0, "friends_recent": 0, "friends_failed": 0, "friends_deferred": 0,
        })
        sync.assert_called_once_with(self.user, today - timedelta(days=1), today)

    def test_health_data_is_user_scoped_and_filterable(self):
        HealthRecord.objects.create(user=self.user, data_type="steps", recorded_on=date(2026, 1, 2), value={"countSum": "123"})
        HealthRecord.objects.create(user=self.other, data_type="steps", recorded_on=date(2026, 1, 2), value={"countSum": "999"})
        HealthRecord.objects.create(user=self.user, data_type="sleep", recorded_on=date(2026, 1, 2), value={"sessions": []})
        response = self.client.get(reverse("health-data"), {"start": "2026-01-01", "end": "2026-01-03", "type": "steps"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()["results"]), 1)
        self.assertEqual(response.json()["results"][0]["value"]["countSum"], "123")

    def test_health_data_rejects_invalid_or_oversized_ranges(self):
        invalid = self.client.get(reverse("health-data"), {"start": "bad-date"})
        oversized = self.client.get(reverse("health-data"), {"start": "2025-01-01", "end": "2026-01-01"})
        reversed_range = self.client.get(reverse("health-data"), {"start": "2026-01-02", "end": "2026-01-01"})
        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(oversized.status_code, 400)
        self.assertEqual(reversed_range.status_code, 400)

