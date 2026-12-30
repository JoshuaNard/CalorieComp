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
from ..services import (
    _camel_case,
    _date_from_rollup,
    _date_from_sleep,
    authorized_credentials,
    build_authorization_url,
    catch_up_start,
    daily_rollup,
    decrypt_token,
    encrypt_token,
    save_connection,
    sleep_sessions,
    sync_daily_health,
)

User = get_user_model()


class GoogleHealthServiceTests(TestCase):
    def test_authorization_url_requests_offline_access_and_scopes(self):
        url = build_authorization_url("state-value")
        params = parse_qs(urlparse(url).query)
        self.assertEqual(params["state"], ["state-value"])
        self.assertEqual(params["access_type"], ["offline"])
        self.assertIn("googlehealth.sleep.readonly", params["scope"][0])

    def test_tokens_are_encrypted_and_decrypted(self):
        encrypted = encrypt_token("private-token")
        self.assertNotEqual(encrypted, "private-token")
        self.assertEqual(decrypt_token(encrypted), "private-token")

    def test_save_connection_preserves_existing_refresh_token_if_google_omits_it(self):
        user = User.objects.create_user(username="jordan", password="a-long-password")
        GoogleHealthConnection.objects.create(
            user=user,
            health_user_id="old-id",
            access_token_encrypted=encrypt_token("old-access"),
            refresh_token_encrypted=encrypt_token("old-refresh"),
        )
        credentials = SimpleNamespace(token="new-access", refresh_token=None, expiry=None, scopes=[])
        connection = save_connection(user, credentials, {"healthUserId": "old-id"})
        self.assertEqual(decrypt_token(connection.refresh_token_encrypted), "old-refresh")
        self.assertEqual(connection.health_user_id, "old-id")
        with self.assertRaisesMessage(ValueError, "Reconnect with the Google account"):
            save_connection(user, credentials, {"healthUserId": "new-id"})

    def test_reads_google_credentials_with_expiry_loaded_from_database(self):
        from ..services import authorized_credentials

        user = User.objects.create_user(username="expiry-user")
        connection = GoogleHealthConnection.objects.create(
            user=user,
            health_user_id="health-id",
            access_token_encrypted=encrypt_token("still-valid"),
            token_expiry=timezone.now() + timedelta(hours=1),
        )
        connection.refresh_from_db()
        self.assertEqual(authorized_credentials(connection).token, "still-valid")

    def test_rollup_date_and_sleep_date_parsing(self):
        self.assertEqual(_date_from_rollup({"civilStartTime": {"date": {"year": 2026, "month": 2, "day": 3}}}), date(2026, 2, 3))
        self.assertEqual(_date_from_sleep({"sleep": {"interval": {"endTime": "2026-02-04T07:00:00Z"}}}), date(2026, 2, 4))
        self.assertEqual(_camel_case("active-energy-burned"), "activeEnergyBurned")

    @patch("health.services.requests.post")
    def test_daily_rollup_sends_google_health_request(self, post):
        response = Mock()
        response.json.return_value = {"rollupDataPoints": [{"steps": {"countSum": "321"}}]}
        post.return_value = response
        points = daily_rollup("access-token", "steps", date(2026, 1, 1), date(2026, 1, 1))
        self.assertEqual(points[0]["steps"]["countSum"], "321")
        args, kwargs = post.call_args
        self.assertIn("dataTypes/steps/dataPoints:dailyRollUp", args[0])
        self.assertEqual(kwargs["headers"]["Authorization"], "Bearer access-token")
        self.assertEqual(kwargs["json"]["range"]["end"]["date"]["day"], 2)

    @patch("health.services.requests.get")
    def test_sleep_sessions_query_uses_civil_date_filter(self, get):
        response = Mock()
        response.json.return_value = {"dataPoints": [{"sleep": {"interval": {"endTime": "2026-01-02T08:00:00Z"}}}]}
        get.return_value = response
        points = sleep_sessions("access-token", date(2026, 1, 1), date(2026, 1, 1))
        self.assertEqual(len(points), 1)
        self.assertIn('sleep.interval.civil_end_time >= "2026-01-01"', get.call_args.kwargs["params"]["filter"])

    @override_settings(GOOGLE_HEALTH_DATA_TYPES=["steps", "sleep"])
    @patch("health.services.sleep_sessions")
    @patch("health.services.daily_rollup")
    @patch("health.services.authorized_credentials")
    def test_sync_persists_rollups_and_sleep_sessions(self, credentials, rollup, sleep):
        user = User.objects.create_user(username="jordan", password="a-long-password")
        GoogleHealthConnection.objects.create(
            user=user,
            health_user_id="health-id",
            access_token_encrypted=encrypt_token("access"),
        )
        credentials.return_value = SimpleNamespace(token="access")
        rollup.return_value = [{
            "civilStartTime": {"date": {"year": 2026, "month": 1, "day": 3}},
            "steps": {"countSum": "321"},
        }]
        sleep.return_value = [{"sleep": {
            "interval": {"endTime": "2026-01-04T08:00:00Z"},
            "summary": {"minutesAsleep": "420"},
        }}]
        count = sync_daily_health(user, date(2026, 1, 1), date(2026, 1, 5))
        self.assertEqual(count, 2)
        self.assertEqual(HealthRecord.objects.get(user=user, data_type="steps").value["countSum"], "321")
        self.assertEqual(HealthRecord.objects.get(user=user, data_type="sleep").recorded_on, date(2026, 1, 4))

    @override_settings(GOOGLE_HEALTH_DATA_TYPES=["exercise"])
    @patch("health.services.requests.get")
    @patch("health.services.authorized_credentials")
    def test_sync_workouts_uses_civil_start_and_records_empty_days(self, credentials, get):
        user = User.objects.create_user(username="runner")
        GoogleHealthConnection.objects.create(user=user, health_user_id="health-id", access_token_encrypted=encrypt_token("access"))
        credentials.return_value = SimpleNamespace(token="access")
        response = Mock()
        response.json.return_value = {"dataPoints": [{"exercise": {
            "interval": {"startTime": "2026-01-02T01:00:00Z", "startUtcOffset": "-18000s"},
            "activeDuration": "1800s",
        }}]}
        get.return_value = response
        self.assertEqual(sync_daily_health(user, date(2026, 1, 1), date(2026, 1, 2)), 2)
        self.assertIn("dataTypes/exercise/dataPoints:reconcile", get.call_args.args[0])
        self.assertIn("exercise.interval.civil_start_time", get.call_args.kwargs["params"]["filter"])
        self.assertEqual(HealthRecord.objects.get(user=user, data_type="exercise", recorded_on=date(2026, 1, 1)).value["sessions"][0]["activeDuration"], "1800s")
        self.assertEqual(HealthRecord.objects.get(user=user, data_type="exercise", recorded_on=date(2026, 1, 2)).value["sessions"], [])

    @patch("health.services.requests.get")
    def test_sleep_stage_heart_rate_uses_only_samples_inside_each_period(self, get):
        from ..services import _sleep_stage_heart_rate

        def sample(time, bpm):
            return {"heartRate": {"sampleTime": {"physicalTime": time}, "beatsPerMinute": str(bpm)}}

        start = "2026-01-04T01:00:00Z"
        boundary = "2026-01-04T01:20:00Z"
        end = "2026-01-04T01:40:00Z"
        session = {
            "interval": {"startTime": start, "endTime": end},
            "stages": [
                {"type": "LIGHT", "startTime": start, "endTime": boundary},
                {"type": "DEEP", "startTime": boundary, "endTime": end},
            ],
        }
        first = Mock(status_code=200)
        first.json.return_value = {
            "dataPoints": [sample(start, 58), sample("2026-01-04T01:15:00Z", 62), sample(boundary, 51)],
            "nextPageToken": "next",
        }
        second = Mock(status_code=200)
        second.json.return_value = {"dataPoints": [sample(end, 80)]}
        get.side_effect = [first, second]

        _sleep_stage_heart_rate("access-token", session)

        self.assertEqual(session["stages"][0]["averageHeartRate"], 60)
        self.assertEqual(session["stages"][0]["heartRateSampleCount"], 2)
        self.assertNotIn("averageHeartRate", session["stages"][1])
        self.assertEqual(get.call_args.kwargs["params"]["pageToken"], "next")
        self.assertIn("heart_rate.sample_time.physical_time", get.call_args.kwargs["params"]["filter"])

    @patch("google.oauth2.credentials.Credentials")
    @patch("google.auth.transport.requests.Request")
    def test_expired_access_token_is_refreshed_and_saved_encrypted(self, request_factory, credentials_factory):
        user = User.objects.create_user(username="refresh-user", password="a-long-password")
        connection = GoogleHealthConnection.objects.create(
            user=user,
            health_user_id="health-id",
            access_token_encrypted=encrypt_token("expired-access"),
            refresh_token_encrypted=encrypt_token("refresh-token"),
        )
        credentials = credentials_factory.return_value
        credentials.expired = True
        credentials.refresh_token = "refresh-token"
        credentials.token = "new-access"
        credentials.expiry = timezone.now() + timedelta(hours=1)
        from ..services import authorized_credentials
        result = authorized_credentials(connection)
        credentials.refresh.assert_called_once()
        connection.refresh_from_db()
        self.assertEqual(result.token, "new-access")
        self.assertEqual(decrypt_token(connection.access_token_encrypted), "new-access")

    def test_sync_validates_range_and_requires_connection(self):
        user = User.objects.create_user(username="jordan", password="a-long-password")
        with self.assertRaisesMessage(ValueError, "start must be on or before end"):
            sync_daily_health(user, date(2026, 1, 2), date(2026, 1, 1))
        with self.assertRaisesMessage(ValueError, "A sync range cannot exceed 90 days"):
            sync_daily_health(user, date(2026, 1, 1), date(2026, 4, 2))
        with self.assertRaisesMessage(ValueError, "No Google Health account is connected"):
            sync_daily_health(user, date(2026, 1, 1), date(2026, 1, 1))



@override_settings(GOOGLE_HEALTH_DATA_TYPES=["steps"])
@patch("health.services.authorized_credentials", return_value=SimpleNamespace(token="access"))
@patch("health.services.daily_rollup", return_value=[])
class CatchUpSyncTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="jordan")
        self.connection = GoogleHealthConnection.objects.create(
            user=self.user, health_user_id="health-id", access_token_encrypted="unused", synced_through=date(2026, 3, 10),
        )

    def set_synced_through(self, day):
        GoogleHealthConnection.objects.filter(pk=self.connection.pk).update(synced_through=day)

    def sync(self, start, end):
        sync_daily_health(User.objects.get(pk=self.user.pk), start, end)
        self.connection.refresh_from_db()
        return self.connection.synced_through

    def test_start_covers_the_gap_but_always_yesterday_and_never_over_30_days(self, *_):
        self.assertEqual(catch_up_start(self.user, date(2026, 3, 14)), date(2026, 3, 10))
        self.assertEqual(catch_up_start(self.user, date(2026, 3, 10)), date(2026, 3, 9))
        self.assertEqual(catch_up_start(self.user, date(2026, 6, 30)), date(2026, 6, 1))

    def test_start_without_a_recorded_sync_uses_the_newest_stored_day(self, *_):
        self.set_synced_through(None)
        self.assertEqual(catch_up_start(self.user, date(2026, 3, 30)), date(2026, 3, 1))
        HealthRecord.objects.create(user=self.user, data_type="steps", recorded_on=date(2026, 3, 20), value={})
        HealthRecord.objects.create(user=self.user, data_type="exercise", recorded_on=date(2026, 3, 29), value={})
        self.assertEqual(catch_up_start(self.user, date(2026, 3, 30)), date(2026, 3, 20))

    def test_a_sync_that_fills_the_gap_moves_the_last_sync_forward(self, *_):
        self.assertEqual(self.sync(date(2026, 3, 10), date(2026, 3, 14)), date(2026, 3, 14))

    def test_syncing_only_today_after_a_break_keeps_the_gap_to_catch_up(self, *_):
        self.assertEqual(self.sync(date(2026, 3, 14), date(2026, 3, 14)), date(2026, 3, 10))

    def test_syncing_older_dates_does_not_move_the_last_sync_back(self, *_):
        self.assertEqual(self.sync(date(2026, 2, 1), date(2026, 2, 28)), date(2026, 3, 10))

    def test_a_failed_sync_is_caught_up_next_time(self, rollup, _):
        rollup.side_effect = RuntimeError("Google is down")
        with self.assertRaises(RuntimeError):
            self.sync(date(2026, 3, 10), date(2026, 3, 14))
        self.connection.refresh_from_db()
        self.assertEqual(self.connection.synced_through, date(2026, 3, 10))
