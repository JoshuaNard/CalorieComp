from datetime import date, datetime, timedelta
from unittest.mock import Mock, patch

import requests
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from ..competition import metric_value
from ..models import GoogleHealthConnection, HealthRecord, OuraConnection, Workout, WorkoutCheckIn
from ..oura import OuraReconnectRequired
from ..services import catch_up_start, encrypt_token, store_workouts, sync_daily_health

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


def run(start, minutes=30, **fields):
    return {"day": start.date().isoformat(), "activity": "running", "calories": 300.0, "distance": 5000.0,
            "start_datetime": start.isoformat(), "end_datetime": (start + timedelta(minutes=minutes)).isoformat(), **fields}


class OuraTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="jordan")
        self.connection = OuraConnection.objects.create(
            user=self.user, access_token_encrypted=encrypt_token("access"),
            refresh_token_encrypted=encrypt_token("refresh"), token_expiry=timezone.now() + timedelta(days=1),
        )
        self.responses = {"daily_activity": [activity()], "sleep": [night()], "workout": [], "heartrate": [], "daily_spo2": [], "vO2_max": []}
        self.status = 200
        self.statuses = {}
        patcher = patch("health.oura_sync.requests.get", side_effect=self.respond)
        self.get = patcher.start()
        self.addCleanup(patcher.stop)

    def respond(self, url, *, params, **kwargs):
        """Serves one document a page."""
        found = self.responses[url.rsplit("/", 1)[1]]
        page = int(params.get("next_token", 0))
        status = self.statuses.get(url.rsplit("/", 1)[1], self.status)
        response = Mock(status_code=status)
        if status >= 400:
            response.raise_for_status.side_effect = requests.HTTPError(response=response)
        response.json.return_value = {
            "data": found[page:page + 1], "next_token": str(page + 1) if page + 1 < len(found) else None,
        }
        return response

    def record(self, data_type, day=DAY):
        return HealthRecord.objects.get(user=self.user, data_type=data_type, recorded_on=day)


class OuraSyncTests(OuraTestCase):
    def test_stores_activity_the_competition_can_score(self):
        self.assertEqual(sync_daily_health(self.user, DAY, DAY), 6)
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

    def test_vitals_for_the_overview_come_from_the_main_sleep(self):
        self.responses["sleep"] = [
            night(type="late_nap", total_sleep_duration=1200, average_hrv=20, lowest_heart_rate=70, average_breath=17.0),
            night(average_hrv=48, lowest_heart_rate=52, average_breath=14.5),
        ]
        self.responses["daily_spo2"] = [{"day": DAY.isoformat(), "spo2_percentage": {"average": 97.2}}]
        self.responses["vO2_max"] = [{"day": DAY.isoformat(), "vo2_max": 44}]
        sync_daily_health(self.user, DAY, DAY)
        self.assertEqual(self.record("daily-heart-rate-variability").value, {"averageHeartRateVariabilityMilliseconds": 48})
        self.assertEqual(self.record("daily-resting-heart-rate").value, {"beatsPerMinute": 52})
        self.assertEqual(self.record("daily-respiratory-rate").value, {"breathsPerMinute": 14.5})
        self.assertEqual(self.record("daily-oxygen-saturation").value, {"averagePercentage": 97.2})
        self.assertEqual(self.record("daily-vo2-max").value, {"vo2Max": 44})
        self.responses["sleep"] = []
        sync_daily_health(self.user, DAY, DAY)
        self.assertFalse(HealthRecord.objects.filter(data_type="daily-resting-heart-rate").exists())

    def test_the_rest_syncs_without_the_optional_permissions(self):
        self.statuses = {"daily_spo2": 403, "vO2_max": 401}
        self.assertEqual(sync_daily_health(self.user, DAY, DAY), 6)
        self.connection.refresh_from_db()
        self.assertFalse(self.connection.needs_reconnect)
        self.responses["daily_spo2"] = [{"day": DAY.isoformat(), "spo2_percentage": None}]
        self.statuses = {}
        sync_daily_health(self.user, DAY, DAY)
        self.assertFalse(HealthRecord.objects.filter(data_type="daily-oxygen-saturation").exists())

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


class OuraWorkoutTests(OuraTestCase):
    def setUp(self):
        super().setUp()
        self.now = timezone.now()
        self.today = self.now.date()

    def sync(self):
        return sync_daily_health(self.user, self.today - timedelta(days=1), self.today)

    def timed(self, minutes_ago, *, ended=None, **fields):
        return Workout.objects.create(
            user=self.user, started_at=self.now - timedelta(minutes=minutes_ago), exercise_type="RUNNING",
            ended_at=self.now - timedelta(minutes=ended) if ended is not None else None, **fields,
        )

    def test_workouts_count_in_the_competition(self):
        start = datetime.fromisoformat(f"{DAY}T18:00:00-05:00")
        self.responses["workout"] = [
            run(start, activity="strengthTraining", distance=None), run(start - timedelta(hours=8), activity="cycling"),
        ]
        sync_daily_health(self.user, DAY - timedelta(days=1), DAY)
        sessions = self.record("exercise").value["sessions"]
        self.assertEqual([session["exerciseType"] for session in sessions], ["BIKING", "STRENGTH_TRAINING"])
        self.assertEqual(sessions[0]["metricsSummary"], {"caloriesKcal": 300.0, "distanceMillimeters": 5000000})
        self.assertNotIn("distanceMillimeters", sessions[1]["metricsSummary"])
        self.assertEqual(metric_value(self.record("exercise")), 60)
        self.assertEqual(metric_value(self.record("exercise", DAY - timedelta(days=1))), 0)

    def test_empty_days_keep_workouts_from_the_other_provider(self):
        google = {"sessions": [{"activeDuration": "600s"}]}
        HealthRecord.objects.create(user=self.user, data_type="exercise", recorded_on=DAY, value=google)
        sync_daily_health(self.user, DAY, DAY)
        self.assertEqual(self.record("exercise").value, google)
        # And the other way round, after going back to Google Health.
        HealthRecord.objects.update(source="oura")
        store_workouts(self.user, {DAY: []}, "google_health")
        self.assertEqual(self.record("exercise").value, google)

    def test_a_workout_removed_in_oura_is_removed_here(self):
        self.responses["workout"] = [run(datetime.fromisoformat(f"{DAY}T18:00:00-05:00"))]
        sync_daily_health(self.user, DAY, DAY)
        self.responses["workout"] = []
        sync_daily_health(self.user, DAY, DAY)
        self.assertEqual(self.record("exercise").value, {"sessions": []})

    @patch("health.checkins.notify_checkin")
    def test_a_recent_workout_asks_for_photos_once(self, notify):
        self.responses["workout"] = [run(self.now - timedelta(minutes=50))]
        with self.captureOnCommitCallbacks(execute=True):
            self.sync()
            self.sync()
        self.assertEqual(WorkoutCheckIn.objects.get().exercise_type, "RUNNING")
        notify.assert_called_once()

    def test_stats_for_a_timed_workout(self):
        workout = self.timed(40, ended=5)
        self.responses["workout"] = [run(self.now - timedelta(minutes=38)), run(self.now - timedelta(minutes=100))]
        self.responses["heartrate"] = [
            {"timestamp": (self.now - timedelta(minutes=ago)).isoformat(), "bpm": bpm, "source": "workout"}
            for ago, bpm in ((60, 190), (30, 120), (10, 150))
        ]
        self.sync()
        workout.refresh_from_db()
        self.assertEqual({key: workout.stats[key] for key in ("steps", "calories", "distance")},
                         {"steps": None, "calories": 300, "distance": 5})
        heart_rate = workout.stats["heart_rate"]
        self.assertEqual((heart_rate["latest"], heart_rate["average"], heart_rate["max"]), (150, 135, 150))

    def test_stats_work_without_the_heart_rate_permission(self):
        workout = self.timed(40)
        self.statuses["heartrate"] = 403
        self.sync()
        workout.refresh_from_db()
        self.assertIsNone(workout.stats["heart_rate"])
        self.connection.refresh_from_db()
        self.assertFalse(self.connection.needs_reconnect)

    def test_opening_a_workout_fetches_from_oura(self):
        workout = self.timed(40)
        self.responses["heartrate"] = [{"timestamp": self.now.isoformat(), "bpm": 99, "source": "awake"}]
        client = APIClient()
        client.force_authenticate(self.user)
        body = client.post(reverse("workout-stats", args=[workout.pk])).json()
        self.assertEqual((body["stats"]["heart_rate"]["latest"], body["stats_failed"]), (99, False))
        self.statuses["heartrate"] = 503
        self.assertTrue(client.post(reverse("workout-stats", args=[workout.pk])).json()["stats_failed"])

    def test_only_a_long_pause_ends_a_forgotten_workout(self):
        workout = self.timed(300)
        self.sync()
        workout.refresh_from_db()
        self.assertIsNone(workout.ended_at)
        paused = self.now - timedelta(hours=3)
        Workout.objects.update(paused_at=paused)
        self.sync()
        workout.refresh_from_db()
        self.assertEqual(workout.ended_at, paused)
