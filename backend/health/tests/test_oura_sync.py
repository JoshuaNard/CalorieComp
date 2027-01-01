from datetime import date, timedelta
from unittest.mock import Mock, patch

import requests
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone

from ..competition import metric_value
from ..models import GoogleHealthConnection, HealthRecord, OuraConnection
from ..oura import OuraReconnectRequired
from ..services import catch_up_start, encrypt_token, sync_daily_health

User = get_user_model()
DAY = date(2026, 12, 20)


def activity(day=DAY, **fields):
    return {"day": day.isoformat(), "steps": 8000, "equivalent_walking_distance": 6500, "active_calories": 420,
            "total_calories": 2400, **fields}


def night(day=DAY, **fields):
    return {
        "day": day.isoformat(), "type": "long_sleep",
        "bedtime_start": f"{day - timedelta(days=1)}T23:00:00.000-05:00", "bedtime_end": f"{day}T06:58:00.000-05:00",
        "total_sleep_duration": 25200, "awake_time": 1680, "time_in_bed": 28680,
        "sleep_phase_5_min": "4221", "app_sleep_phase_5_min": None,
        "heart_rate": {"interval": 300.0, "items": [70.0, 60.0, None, 50.0],
                       "timestamp": f"{day - timedelta(days=1)}T23:00:00.000-05:00"},
        **fields,
    }


class OuraSyncTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="jordan")
        self.connection = OuraConnection.objects.create(
            user=self.user, access_token_encrypted=encrypt_token("access"),
            refresh_token_encrypted=encrypt_token("refresh"), token_expiry=timezone.now() + timedelta(days=1),
        )
        self.responses = {"daily_activity": [activity()], "sleep": [night()]}
        self.status = 200
        patcher = patch("health.oura_sync.requests.get", side_effect=self.respond)
        self.get = patcher.start()
        self.addCleanup(patcher.stop)

    def respond(self, url, *, params, **kwargs):
        """Serves one document a page."""
        found = self.responses[url.rsplit("/", 1)[1]]
        page = int(params.get("next_token", 0))
        response = Mock(status_code=self.status)
        if self.status >= 400:
            response.raise_for_status.side_effect = requests.HTTPError(response=response)
        response.json.return_value = {
            "data": found[page:page + 1], "next_token": str(page + 1) if page + 1 < len(found) else None,
        }
        return response

    def record(self, data_type, day=DAY):
        return HealthRecord.objects.get(user=self.user, data_type=data_type, recorded_on=day)

    def test_stores_activity_the_competition_can_score(self):
        self.assertEqual(sync_daily_health(self.user, DAY, DAY), 5)
        self.assertEqual(metric_value(self.record("steps")), 8000)
        self.assertEqual(metric_value(self.record("distance")), 6.5)
        self.assertEqual(metric_value(self.record("active-energy-burned")), 420)
        self.assertEqual(metric_value(self.record("sleep")), 7)
        self.assertEqual(self.record("steps").source, "oura")

    def test_sleep_stages_merge_and_carry_heart_rate(self):
        sync_daily_health(self.user, DAY, DAY)
        session = self.record("sleep").value["sessions"][0]
        self.assertEqual(session["metadata"], {"mainSleep": True, "nap": False})
        self.assertEqual(session["interval"]["startUtcOffset"], "-18000s")
        self.assertEqual(session["summary"], {"minutesAsleep": "420", "minutesAwake": "28", "minutesInSleepPeriod": "478"})
        self.assertEqual(
            [(stage["type"], stage["startTime"][11:16], stage["endTime"][11:16], stage.get("averageHeartRate"))
             for stage in session["stages"]],
            [("AWAKE", "23:00", "23:05", 70), ("LIGHT", "23:05", "23:15", 60), ("DEEP", "23:15", "23:20", 50)],
        )

    def test_stages_never_run_past_the_end_of_the_sleep(self):
        self.responses["sleep"] = [night(bedtime_end=f"{DAY - timedelta(days=1)}T23:12:00.000-05:00", sleep_phase_5_min="2231")]
        sync_daily_health(self.user, DAY, DAY)
        session = self.record("sleep").value["sessions"][0]
        self.assertEqual([stage["type"] for stage in session["stages"]], ["LIGHT", "REM"])
        self.assertEqual(session["stages"][-1]["endTime"], session["interval"]["endTime"])

    def test_naps_are_kept_apart_and_rejected_sleep_is_left_out(self):
        self.responses["sleep"] = [
            night(type="sleep", total_sleep_duration=1800), night(), night(type="rest"), night(type="deleted"),
        ]
        sync_daily_health(self.user, DAY, DAY)
        sessions = self.record("sleep").value["sessions"]
        self.assertEqual([session["metadata"] for session in sessions],
                         [{"mainSleep": True, "nap": False}, {"mainSleep": False, "nap": True}])
        self.assertEqual(metric_value(self.record("sleep")), 7.5)

    def test_a_late_nap_is_never_the_main_sleep(self):
        self.responses["sleep"] = [night(type="late_nap", total_sleep_duration=10000), night(type="sleep", total_sleep_duration=9000)]
        sync_daily_health(self.user, DAY, DAY)
        sessions = self.record("sleep").value["sessions"]
        self.assertEqual([session["metadata"]["mainSleep"] for session in sessions], [False, True])
        self.assertEqual([session["metadata"]["nap"] for session in sessions], [True, False])

    def test_sleep_without_details(self):
        self.responses["sleep"] = [night(sleep_phase_5_min=None, heart_rate=None, awake_time=None)]
        sync_daily_health(self.user, DAY, DAY)
        session = self.record("sleep").value["sessions"][0]
        self.assertEqual(session["stages"], [])
        self.assertNotIn("minutesAwake", session["summary"])

    def test_sleep_deleted_in_oura_is_removed_but_google_history_stays(self):
        sync_daily_health(self.user, DAY, DAY)
        earlier = DAY - timedelta(days=1)
        HealthRecord.objects.create(user=self.user, data_type="sleep", recorded_on=earlier, value={"sessions": []})
        self.responses["sleep"] = []
        sync_daily_health(self.user, earlier, DAY)
        self.assertEqual(list(HealthRecord.objects.filter(data_type="sleep").values_list("recorded_on", flat=True)), [earlier])

    def test_asks_for_a_day_either_side_but_stores_only_the_requested_days(self):
        self.responses["daily_activity"] = [activity(DAY + timedelta(days=offset)) for offset in (-1, 0, 1)]
        sync_daily_health(self.user, DAY, DAY)
        params = self.get.call_args_list[0].kwargs["params"]
        self.assertEqual((params["start_date"], params["end_date"]), ("2026-12-19", "2026-12-21"))
        self.assertEqual(HealthRecord.objects.filter(data_type="steps").get().recorded_on, DAY)

    def test_catches_up_30_days_first_then_always_rechecks_a_week(self):
        self.assertEqual(catch_up_start(self.user, DAY), DAY - timedelta(days=29))
        sync_daily_health(self.user, DAY, DAY)
        self.assertEqual(catch_up_start(self.user, DAY), DAY - timedelta(days=29))
        sync_daily_health(self.user, DAY - timedelta(days=29), DAY)
        self.assertEqual(catch_up_start(self.user, DAY), DAY - timedelta(days=6))
        self.assertEqual(catch_up_start(self.user, DAY + timedelta(days=10)), DAY)

    def test_removed_access_asks_to_reconnect(self):
        self.status = 401
        with self.assertRaises(OuraReconnectRequired):
            sync_daily_health(self.user, DAY, DAY)
        self.connection.refresh_from_db()
        self.assertTrue(self.connection.needs_reconnect)
        self.assertIsNone(self.connection.synced_through)

    def test_a_token_replaced_during_the_sync_does_not_ask_to_reconnect(self):
        self.status = 401
        with patch("health.oura_sync.access_token_for", return_value="older"), self.assertRaises(requests.HTTPError):
            sync_daily_health(self.user, DAY, DAY)
        self.connection.refresh_from_db()
        self.assertFalse(self.connection.needs_reconnect)

    def test_lapsed_membership_is_explained(self):
        self.status = 403
        with self.assertRaisesMessage(ValueError, "Oura Membership"):
            sync_daily_health(self.user, DAY, DAY)

    @patch("health.management.commands.watch_workouts.sync_daily_health")
    def test_background_sync_covers_oura_except_when_it_needs_reconnecting(self, sync):
        GoogleHealthConnection.objects.create(user=self.user, health_user_id="health", access_token_encrypted="unused")
        today = timezone.localdate()
        call_command("watch_workouts", "--once")
        sync.assert_called_once_with(self.user, today - timedelta(days=29), today)
        sync.reset_mock()
        OuraConnection.objects.update(needs_reconnect=True)
        call_command("watch_workouts", "--once")
        sync.assert_not_called()
