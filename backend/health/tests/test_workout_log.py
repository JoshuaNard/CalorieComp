from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from ..models import GoogleHealthConnection, Workout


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

    def post(self, name, workout):
        return self.client.post(reverse(name, args=[workout.pk]))

    def edit(self, workout, **changes):
        return self.client.patch(reverse("workout-detail", args=[workout.pk]), changes, format="json")

    def test_begin_and_end(self):
        begun = self.client.post(reverse("workouts"), {"type": "RUNNING"}, format="json")
        self.assertEqual(begun.status_code, 201)
        workout = Workout.objects.get()
        self.assertEqual(self.client.get(reverse("workouts")).json()["active"]["id"], workout.pk)
        ended = self.post("workout-end", workout).json()
        self.assertEqual((ended["type"], ended["ended_by"]), ("RUNNING", "user"))
        listed = self.client.get(reverse("workouts")).json()
        self.assertIsNone(listed["active"])
        self.assertEqual([item["id"] for item in listed["recent"]], [workout.pk])

    def test_beginning_twice_keeps_one_workout_in_progress(self):
        first = self.client.post(reverse("workouts"))
        second = self.client.post(reverse("workouts"))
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
        self.client.post(reverse("workouts"))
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
