from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import Mock, patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone

from ..models import GoogleHealthConnection, Workout, WorkoutCheckIn, WorkoutPushSubscription
from ..services import sync_daily_health
from ..workout_autoend import end_forgotten_workout, forgotten_end

START = datetime(2026, 3, 10, 18, 0, tzinfo=UTC)
RESTING = 60


def heart_rate(*parts, start=START):
    """Readings every 10 seconds from (minutes, bpm) parts; None leaves a gap."""
    readings, time = {}, start
    for minutes, bpm in parts:
        for _ in range(minutes * 6):
            if bpm is not None:
                readings[time] = bpm
            time += timedelta(seconds=10)
    return readings


def after(minutes):
    return START + timedelta(minutes=minutes)


class ForgottenEndTests(SimpleTestCase):
    def end(self, *parts, resumed_at=None):
        return forgotten_end(heart_rate(*parts), RESTING, resumed_at)

    def test_ends_when_heart_rate_dropped_not_when_it_settled(self):
        # 40 minutes of work, 10 minutes settling, then near resting.
        self.assertEqual(self.end((40, 140), (10, 90), (20, 72)), after(40))

    def test_waits_for_the_whole_quiet_period(self):
        self.assertIsNone(self.end((40, 140), (19, 72)))

    def test_rests_between_sets_do_not_end_it(self):
        self.assertIsNone(self.end(*[(2, 130), (8, 75)] * 6))

    def test_a_quiet_start_does_not_end_it(self):
        self.assertIsNone(self.end((40, 70)))
        self.assertIsNone(self.end((30, 70), (20, 130)))

    def test_a_short_burst_does_not_restart_the_quiet_period_but_a_long_one_does(self):
        self.assertEqual(self.end((40, 140), (10, 72), (2, 95), (10, 72)), after(40))
        self.assertIsNone(self.end((40, 140), (10, 72), (5, 95), (10, 72)))

    def test_missing_readings_are_not_quiet(self):
        self.assertIsNone(self.end((40, 140), (5, 72), (30, None), (5, 72)))
        self.assertIsNone(self.end())

    def test_being_active_later_does_not_hide_the_end(self):
        self.assertEqual(self.end((40, 140), (25, 72), (30, 110)), after(40))

    def test_heart_rate_from_before_resuming_does_not_end_it_again(self):
        parts = [(40, 140), (30, 72)]
        self.assertIsNone(self.end(*parts, resumed_at=after(65)))
        self.assertEqual(self.end(*parts, (20, 72), resumed_at=after(65)), after(65))
        self.assertEqual(self.end(*parts, (20, 140), (20, 72), resumed_at=after(70)), after(90))


class EndForgottenWorkoutTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username="alex")
        GoogleHealthConnection.objects.create(user=self.user, health_user_id="alex", access_token_encrypted="unused")
        self.start = timezone.now().replace(second=0, microsecond=0) - timedelta(minutes=90)
        self.workout = Workout.objects.create(user=self.user, started_at=self.start)
        self.readings = heart_rate((40, 140), (30, 70), start=self.start)
        self.resting = [
            {"dailyRestingHeartRate": {"date": {"year": 2026, "month": 3, "day": day}, "beatsPerMinute": bpm}}
            for day, bpm in ((8, "90"), (9, "60"), (7, "95"))
        ]
        self.google = self.enterContext(patch("health.services.requests.get", side_effect=self.answer))

    def answer(self, url, **_):
        response = Mock(status_code=200)
        response.json.return_value = {"dataPoints": self.resting if "daily-resting-heart-rate" in url else [
            {"heartRate": {"sampleTime": {"physicalTime": time.isoformat()}, "beatsPerMinute": str(bpm)}}
            for time, bpm in self.readings.items()
        ]}
        return response

    def assert_ended(self):
        self.workout.refresh_from_db()
        self.assertEqual(self.workout.ended_at, self.start + timedelta(minutes=40))
        self.assertEqual(self.workout.ended_by, "heart_rate")

    def assert_in_progress(self):
        self.workout.refresh_from_db()
        self.assertIsNone(self.workout.ended_at)

    def test_ends_using_the_newest_resting_heart_rate(self):
        checkin = WorkoutCheckIn.objects.create(user=self.user, workout=self.workout, started_at=self.start)
        with patch("health.workout_autoend.notify_workout_ended") as notify, self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(end_forgotten_workout(self.user, "token"), self.workout)
        self.assert_ended()
        checkin.refresh_from_db()
        self.assertIsNotNone(checkin.posted_at)
        notify.assert_called_once_with(self.user.pk, self.workout.pk)

    def test_a_pause_ends_only_once_it_is_clearly_forgotten(self):
        paused = timezone.now() - timedelta(minutes=50)
        Workout.objects.update(paused_at=paused)
        self.assertIsNone(end_forgotten_workout(self.user, "token"))
        Workout.objects.update(started_at=self.start - timedelta(hours=3), paused_at=paused - timedelta(hours=2))
        end_forgotten_workout(self.user, "token")
        self.workout.refresh_from_db()
        self.assertEqual(self.workout.ended_at, paused - timedelta(hours=2))
        self.google.assert_not_called()

    def test_does_nothing_without_a_resting_heart_rate(self):
        self.resting = []
        self.assertIsNone(end_forgotten_workout(self.user, "token"))
        self.assert_in_progress()

    def test_does_not_ask_google_when_no_workout_could_be_forgotten(self):
        Workout.objects.update(started_at=timezone.now() - timedelta(minutes=5))
        end_forgotten_workout(self.user, "token")
        Workout.objects.all().delete()
        end_forgotten_workout(self.user, "token")
        self.google.assert_not_called()

    def test_a_change_made_while_google_answers_wins(self):
        def resume_first(url, **kwargs):
            Workout.objects.update(resumed_at=timezone.now())
            return self.answer(url, **kwargs)
        self.google.side_effect = resume_first
        self.assertIsNone(end_forgotten_workout(self.user, "token"))
        self.assert_in_progress()

    @override_settings(GOOGLE_HEALTH_DATA_TYPES=[])
    @patch("health.services.authorized_credentials", return_value=SimpleNamespace(token="token"))
    def test_a_sync_ends_it_and_survives_a_failed_check(self, _):
        today = timezone.localdate()
        self.google.side_effect = RuntimeError("Google is down")
        self.assertEqual(sync_daily_health(self.user, today, today), 0)
        self.assert_in_progress()
        self.google.side_effect = self.answer
        with patch("health.workout_stats.requests.post") as totals:
            totals.return_value.json.return_value = {}
            sync_daily_health(self.user, today, today)
        self.assert_ended()

    @patch("health.management.commands.watch_workouts.sync_daily_health", Mock())
    @patch("health.management.commands.watch_workouts.sync_exercise_sessions")
    @patch("health.management.commands.watch_workouts.authorized_credentials", return_value=SimpleNamespace(token="token"))
    def test_the_watcher_ends_it_without_notifications_turned_on(self, credentials, sync):
        call_command("watch_workouts", "--once")
        self.assert_ended()
        sync.assert_not_called()
        WorkoutPushSubscription.objects.create(user=self.user, endpoint="https://example.com/push", p256dh="key", auth="auth")
        call_command("watch_workouts", "--once")
        sync.assert_called_once()
