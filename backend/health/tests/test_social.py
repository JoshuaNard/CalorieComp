from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from ..models import CompetitionPreferences, Friendship, GoogleHealthConnection, HealthRecord


class FriendActivityTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(username="alex")
        self.friend = User.objects.create_user(username="jordan")
        self.private = User.objects.create_user(username="maya")
        self.stranger = User.objects.create_user(username="sam")
        for user in (self.user, self.friend):
            GoogleHealthConnection.objects.create(user=user, health_user_id=user.username, access_token_encrypted="unused")
        for friend in (self.friend, self.private):
            Friendship.objects.create(requester=self.user, recipient=friend, status=Friendship.Status.ACCEPTED)
        Friendship.objects.create(requester=self.stranger, recipient=self.user, status=Friendship.Status.PENDING)
        CompetitionPreferences.objects.create(user=self.friend, share_activity=True, workout_goal=120)
        CompetitionPreferences.objects.create(user=self.private, share_extended_progress=True)
        CompetitionPreferences.objects.create(user=self.stranger, share_activity=True)
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.today = timezone.localdate()
        for user in (self.friend, self.private, self.stranger):
            HealthRecord.objects.create(user=user, recorded_on=self.today, data_type="exercise", value={"sessions": [{
                "exerciseType": "RUNNING", "activeDuration": "1800s",
                "metricsSummary": {"caloriesKcal": 240, "distanceMillimeters": 5000000, "heartRate": 140},
                "route": {"coordinates": [1, 2]},
            }]})
        HealthRecord.objects.create(user=self.friend, recorded_on=self.today - timedelta(days=1),
                                    data_type="steps", value={"countSum": "6000"})
        HealthRecord.objects.create(user=self.friend, recorded_on=self.today - timedelta(days=31),
                                    data_type="exercise", value={"sessions": [{"activeDuration": "3600s"}]})

    def test_feed_only_includes_accepted_friends_with_explicit_activity_sharing(self):
        response = self.client.get(reverse("friend-activity"))
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertFalse(data["share_activity"])
        self.assertEqual(data["friends"], [
            {"username": "jordan", "sharing": True}, {"username": "maya", "sharing": False},
        ])
        self.assertEqual(len(data["workouts"]), 1)
        workout = data["workouts"][0]
        self.assertEqual(workout["username"], "jordan")
        self.assertEqual(workout["minutes"], 30)
        self.assertEqual(workout["distance"], 5)
        self.assertEqual(workout["calories"], 240)
        self.assertNotIn("route", workout)
        self.assertNotIn("metricsSummary", workout)

    def test_friend_overview_uses_their_goals_and_daily_totals(self):
        response = self.client.get(reverse("friend-overview", args=["jordan"]))
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["goals"]["workout_goal"], 120)
        self.assertEqual(data["totals"]["workouts"], 30)
        self.assertEqual(data["totals"]["steps"], 6000)
        self.assertEqual(len(data["days"]), 7)
        self.assertEqual(data["days"][-2]["steps"], 6000)
        self.assertIsNone(data["days"][-1]["steps"])
        self.assertEqual(len(data["workouts"]), 1)
        self.assertEqual(self.client.get(reverse("friend-overview", args=["maya"])).status_code, 403)
        self.assertEqual(self.client.get(reverse("friend-overview", args=["sam"])).status_code, 404)

    def test_revocation_is_enforced_on_subsequent_feed_and_overview_requests(self):
        self.client.force_authenticate(self.friend)
        response = self.client.patch(reverse("friend-activity"), {"share_activity": False}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()["share_activity"])
        self.client.force_authenticate(self.user)
        self.assertEqual(self.client.get(reverse("friend-activity")).json()["workouts"], [])
        self.assertEqual(self.client.get(reverse("friend-overview", args=["jordan"])).status_code, 403)

    def test_requires_account_access_and_valid_sharing_value(self):
        self.assertEqual(self.client.patch(reverse("friend-activity"), {"share_activity": "true"}, format="json").status_code, 400)
        self.client.force_authenticate(self.private)
        self.assertEqual(self.client.get(reverse("friend-activity")).status_code, 403)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(reverse("friend-activity")).status_code, 401)
