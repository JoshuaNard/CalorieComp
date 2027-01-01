from datetime import timedelta
from unittest.mock import Mock, patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from ..checkins import prompt_for_synced_workout
from ..models import GoogleHealthConnection, HealthRecord, Workout, WorkoutCheckIn
from .test_checkins import photo


class WorkoutLogTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(username="alex")
        self.other = User.objects.create_user(username="maya")
        for user in (self.user, self.other):
            GoogleHealthConnection.objects.create(user=user, health_user_id=user.username, access_token_encrypted="unused")
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.now = timezone.now()

    def ended(self, ago=timedelta(minutes=10), length=timedelta(minutes=45), **fields):
        end = self.now - ago
        return Workout.objects.create(**{
            "user": self.user, "started_at": end - length, "ended_at": end, "ended_by": "heart_rate", **fields,
        })

    def begin(self, **data):
        return self.client.post(reverse("workouts"), {"front": photo("f.jpg"), "rear": photo("r.jpg"), **data}, format="multipart")

    def post(self, name, workout):
        return self.client.post(reverse(name, args=[workout.pk]))

    def edit(self, workout, **changes):
        return self.client.patch(reverse("workout-detail", args=[workout.pk]), changes, format="json")

    def test_begin_and_end(self):
        begun = self.begin(type="RUNNING")
        self.assertEqual(begun.status_code, 201)
        workout = Workout.objects.get()
        self.assertEqual(self.client.get(reverse("workouts")).json()["active"]["id"], workout.pk)
        ended = self.post("workout-end", workout).json()
        self.assertEqual((ended["type"], ended["ended_by"]), ("RUNNING", "user"))
        listed = self.client.get(reverse("workouts")).json()
        self.assertIsNone(listed["active"])
        self.assertEqual([item["id"] for item in listed["recent"]], [workout.pk])

    def test_beginning_twice_keeps_one_workout_in_progress(self):
        first = self.begin()
        second = self.begin()
        self.assertEqual(second.status_code, 200)
        self.assertEqual(first.json()["id"], second.json()["id"])

    def test_ending_again_keeps_the_first_end_time(self):
        workout = self.ended()
        self.assertEqual(self.post("workout-end", workout).json()["ended_by"], "heart_rate")
        workout.refresh_from_db()
        self.assertEqual(workout.ended_at, self.now - timedelta(minutes=10))

    def test_resume_continues_from_the_original_start(self):
        workout = self.ended()
        response = self.post("workout-resume", workout)
        self.assertEqual(response.status_code, 200)
        started_at = workout.started_at
        workout.refresh_from_db()
        self.assertEqual((workout.started_at, workout.ended_at, workout.ended_by), (started_at, None, ""))
        self.assertGreaterEqual(workout.resumed_at, self.now)

    def test_only_the_latest_recent_workout_can_be_resumed(self):
        old = self.ended(ago=timedelta(hours=5))
        self.assertEqual(self.post("workout-resume", old).status_code, 409)
        earlier = self.ended(ago=timedelta(hours=2))
        self.begin()
        self.assertEqual(self.post("workout-resume", earlier).status_code, 409)

    def test_edit_times_and_type(self):
        workout = self.ended()
        end = self.now - timedelta(minutes=5)
        response = self.edit(workout, type="BIKING", ended_at=end.isoformat())
        self.assertEqual(response.status_code, 200)
        workout.refresh_from_db()
        self.assertEqual((workout.exercise_type, workout.ended_at, workout.ended_by), ("BIKING", end, "user"))

    def test_edit_rejects_impossible_values(self):
        workout = self.ended()
        for changes in (
            {"type": "NAPPING"}, {"type": []}, {"ended_at": "soon"}, {"ended_at": None}, {"ended_at": "2026-02-30T10:00:00Z"},
            {"ended_at": "2026-02-20T10:00:00"},
            {"ended_at": (self.now + timedelta(hours=1)).isoformat()},
            {"ended_at": workout.started_at.isoformat()},
            {"started_at": (self.now - timedelta(days=2)).isoformat()},
        ):
            with self.subTest(changes):
                self.assertEqual(self.edit(workout, **changes).status_code, 400)
        before = workout.ended_at
        workout.refresh_from_db()
        self.assertEqual((workout.ended_at, workout.exercise_type), (before, "WORKOUT"))

    def test_delete(self):
        workout = self.ended()
        self.assertEqual(self.client.delete(reverse("workout-detail", args=[workout.pk])).status_code, 204)
        self.assertFalse(Workout.objects.exists())

    def test_other_peoples_workouts_are_out_of_reach(self):
        workout = self.ended(user=self.other)
        self.assertEqual(self.client.get(reverse("workouts")).json(), {"active": None, "recent": []})
        self.assertEqual(self.edit(workout, type="RUNNING").status_code, 404)
        self.assertEqual(self.client.delete(reverse("workout-detail", args=[workout.pk])).status_code, 404)
        for name in ("workout-end", "workout-resume"):
            self.assertEqual(self.post(name, workout).status_code, 404)

    def test_requires_sign_in_and_linked_health(self):
        GoogleHealthConnection.objects.filter(user=self.user).delete()
        self.assertEqual(self.client.post(reverse("workouts")).status_code, 403)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(reverse("workouts")).status_code, 401)

    def test_beginning_needs_both_photos_and_a_known_type(self):
        self.assertEqual(self.client.post(reverse("workouts"), {"front": photo("f.jpg")}, format="multipart").status_code, 400)
        self.assertEqual(self.begin(type="NAPPING").status_code, 400)
        self.assertFalse(Workout.objects.exists())
        self.assertFalse(WorkoutCheckIn.objects.exists())

    def feed(self):
        return self.client.get(reverse("friend-activity")).json()["check_ins"]

    def test_photos_are_posted_when_the_workout_ends_and_taken_back_on_resume(self):
        self.begin(type="BASKETBALL", caption=" Pickup game ")
        workout = Workout.objects.get()
        listed = self.client.get(reverse("check-ins")).json()
        self.assertEqual((listed["workout_in_progress"], listed["pending"]), (True, []))
        self.assertEqual(self.feed(), [])
        Workout.objects.update(started_at=self.now - timedelta(minutes=30), stats={"calories": 210, "distance": 1.5})
        self.post("workout-end", workout)
        post = self.feed()[0]
        self.assertEqual((post["type"], post["caption"]), ("BASKETBALL", "Pickup game"))
        self.assertEqual(post["results"], {"minutes": 30, "calories": 210, "distance": 1.5})
        self.post("workout-resume", workout)
        self.assertEqual(self.feed(), [])
        self.post("workout-end", workout)
        self.assertEqual(len(self.feed()), 1)
        self.edit(workout, type="TENNIS")
        self.assertEqual(self.feed()[0]["type"], "TENNIS")
        self.client.delete(reverse("workout-detail", args=[workout.pk]))
        self.assertEqual(self.feed(), [])

    @patch("health.checkins.notify_checkin")
    def test_the_watch_recording_fills_in_results_but_keeps_the_chosen_type(self, notify):
        self.begin(type="BASKETBALL")
        workout = Workout.objects.get()
        session = {
            "exerciseType": "AEROBIC_WORKOUT", "interval": {"startTime": (workout.started_at + timedelta(minutes=2)).isoformat()},
            "activeDuration": "2400s", "metricsSummary": {"caloriesKcal": 320},
        }
        with patch("health.checkins.timezone.now", return_value=timezone.now() + timedelta(hours=1)), self.captureOnCommitCallbacks(execute=True):
            prompt_for_synced_workout(self.user, session)
        notify.assert_not_called()
        HealthRecord.objects.create(user=self.user, data_type="exercise", recorded_on=timezone.localdate(), value={"sessions": [session]})
        self.post("workout-end", workout)
        post = self.feed()[0]
        self.assertEqual((post["type"], post["results"]["calories"], post["results_source"]), ("BASKETBALL", 320, "synced"))
        # The length is the one timed in the app, not the watch's.
        timed = Workout.objects.get()
        self.assertEqual(post["results"]["minutes"], round(timed.minutes, 1))
        self.assertNotEqual(post["results"]["minutes"], round(float(session["activeDuration"][:-1]) / 60, 1))

    def test_pauses_do_not_count(self):
        workout = Workout.objects.create(user=self.user, started_at=self.now - timedelta(minutes=60))
        self.assertIsNotNone(self.post("workout-pause", workout).json()["paused_at"])
        Workout.objects.update(paused_at=self.now - timedelta(minutes=20))
        resumed = self.post("workout-resume", workout).json()
        self.assertIsNone(resumed["paused_at"])
        self.assertAlmostEqual(resumed["paused_seconds"], 1200, delta=5)
        self.post("workout-pause", workout)
        Workout.objects.update(paused_at=self.now - timedelta(minutes=10))
        self.post("workout-end", workout)
        workout.refresh_from_db()
        self.assertAlmostEqual(workout.minutes, 30, delta=0.2)
        self.assertEqual(self.post("workout-pause", workout).status_code, 409)
        self.assertEqual(self.edit(workout, started_at=(self.now - timedelta(minutes=25)).isoformat()).status_code, 400)


@patch("health.workout_log.authorized_credentials", return_value=Mock(token="token"))
@patch("health.services.requests.get")
@patch("health.workout_stats.requests.post")
class WorkoutStatsTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username="alex")
        GoogleHealthConnection.objects.create(user=self.user, health_user_id="alex", access_token_encrypted="unused")
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.start = timezone.now() - timedelta(minutes=30)
        self.workout = Workout.objects.create(user=self.user, started_at=self.start)
        self.url = reverse("workout-stats", args=[self.workout.pk])

    def google(self, post, get):
        def totals(url, json, **_):
            value = {"steps/": {"steps": {"countSum": "2400"}}, "active": {"activeEnergyBurned": {"kcalSum": 180.4}}}
            point = next((item for key, item in value.items() if f"dataTypes/{key}" in url), None)
            response = Mock()
            response.json.return_value = {"rollupDataPoints": [point] if point else []}
            return response
        post.side_effect = totals
        get.return_value = Mock(status_code=200)
        get.return_value.json.return_value = {"dataPoints": [
            {"heartRate": {"sampleTime": {"physicalTime": (self.start + timedelta(minutes=after)).isoformat()}, "beatsPerMinute": bpm}}
            for after, bpm in ((20, "120"), (5, "150"), (10, "90"))
        ]}

    def test_returns_totals_since_the_start_and_the_latest_heart_rate(self, post, get, _):
        self.google(post, get)
        stats = self.client.post(self.url).json()["stats"]
        self.assertEqual((stats["steps"], stats["calories"], stats["distance"]), (2400, 180.4, None))
        self.assertEqual((stats["heart_rate"]["latest"], stats["heart_rate"]["average"], stats["heart_rate"]["max"]), (120, 120, 150))
        self.assertEqual(post.call_args.kwargs["json"]["range"]["startTime"], self.start.isoformat())
        # Asking again straight away still fetches, so opening the workout is never behind.
        calls = post.call_count
        self.assertFalse(self.client.post(self.url).json()["stats_failed"])
        self.assertEqual(post.call_count, calls * 2)

    def test_keeps_the_last_numbers_when_google_fails(self, post, get, _):
        Workout.objects.update(stats={"steps": 10})
        post.side_effect = RuntimeError("down")
        response = self.client.post(self.url)
        self.assertEqual((response.status_code, response.json()["stats"]), (200, {"steps": 10}))
        self.assertTrue(response.json()["stats_failed"])
