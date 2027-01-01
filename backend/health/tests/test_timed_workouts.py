from datetime import datetime, time, timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from ..models import CompetitionPreferences, Friendship, GoogleHealthConnection, HealthRecord, Workout


class TimedWorkoutMinutesTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(username="alex")
        self.friend = User.objects.create_user(username="jordan")
        for user in (self.user, self.friend):
            GoogleHealthConnection.objects.create(user=user, health_user_id=user.username, access_token_encrypted="unused")
        Friendship.objects.create(requester=self.friend, recipient=self.user, status=Friendship.Status.ACCEPTED)
        CompetitionPreferences.objects.create(user=self.user).friends.set([self.friend])
        self.sharing = CompetitionPreferences.objects.create(
            user=self.friend, share_progress=True, share_extended_progress=True, share_activity=True,
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.yesterday = timezone.localdate() - timedelta(days=1)
        self.noon = timezone.make_aware(datetime.combine(self.yesterday, time(12)))

    def timed(self, minutes=45, start=None, user=None):
        start = start or self.noon
        end = start + timedelta(minutes=minutes) if minutes else None
        return Workout.objects.create(user=user or self.user, started_at=start, ended_at=end)

    def watch(self, *sessions, user=None):
        """Store synced workouts from (minutes after noon, length) pairs."""
        HealthRecord.objects.create(user=user or self.user, data_type="exercise", recorded_on=self.yesterday, value={"sessions": [
            {"interval": {"startTime": (self.noon + timedelta(minutes=after)).isoformat()}, "activeDuration": f"{length * 60}s"}
            for after, length in sessions
        ]})

    def person(self, name="alex"):
        people = self.client.get(reverse("competition")).json()["participants"]
        return next(person for person in people if person["username"] == name)

    def test_counts_on_the_day_it_started_when_the_watch_recorded_nothing(self):
        self.timed()
        person = self.person()
        self.assertEqual(person["workouts"], 45)
        self.assertEqual({day["date"]: day["workouts"] for day in person["days"]}[self.yesterday.isoformat()], 45)

    def test_counts_instead_of_every_watch_recording_it_overlaps(self):
        self.timed()
        self.watch((-5, 10), (30, 60))
        person = self.person()
        self.assertEqual(person["workouts"], 45)
        self.assertEqual({day["date"]: day["workouts"] for day in person["days"]}[self.yesterday.isoformat()], 45)

    def test_another_persons_timed_workout_changes_nothing(self):
        self.timed(user=self.friend)
        self.watch((3, 40))
        self.assertEqual(self.person()["workouts"], 40)

    def test_a_watch_workout_counts_while_the_timed_one_is_in_progress(self):
        self.timed(minutes=None)
        self.watch((3, 40))
        self.assertEqual(self.person()["workouts"], 40)

    def test_adds_to_a_separate_watch_workout(self):
        self.timed()
        self.watch((-60, 30), (45, 10))
        self.assertEqual(self.person()["workouts"], 85)

    def test_ignores_workouts_in_progress_and_outside_the_week(self):
        self.timed(minutes=None)
        self.timed(start=self.noon - timedelta(days=7))
        self.assertIsNone(self.person()["workouts"])

    def test_friends_see_them_only_when_shared(self):
        self.timed(user=self.friend)
        self.assertEqual(self.person("jordan")["workouts"], 45)
        overview = self.client.get(reverse("friend-overview", args=["jordan"])).json()
        self.assertEqual(overview["totals"]["workouts"], 45)
        self.sharing.share_extended_progress = False
        self.sharing.save()
        self.assertIsNone(self.person("jordan")["workouts"])
