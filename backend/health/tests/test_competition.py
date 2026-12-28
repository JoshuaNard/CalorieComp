from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from ..services import note_synced, recently_synced, sync_daily_health
from ..models import CompetitionPreferences, Friendship, GoogleAccount, GoogleHealthConnection, HealthRecord, WorkoutCheckIn


class CompetitionTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(username="alex")
        self.friend = User.objects.create_user(username="jordan")
        self.stranger = User.objects.create_user(username="maya")
        Friendship.objects.create(requester=self.friend, recipient=self.user, status=Friendship.Status.ACCEPTED)
        GoogleHealthConnection.objects.create(user=self.user, health_user_id="alex-health", access_token_encrypted="unused")
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.url = reverse("competition")
        self.preferences = {"friends": ["jordan"], "step_goal": 10000, "share_progress": False}

    def test_saved_friends_and_progress_respect_sharing_and_date_range(self):
        today = timezone.localdate()
        for user, day, count in [
            (self.user, today, 3000),
            (self.friend, today, 5000),
            (self.friend, today - timedelta(days=6), 8000),
            (self.friend, today - timedelta(days=7), 9000),
        ]:
            HealthRecord.objects.create(user=user, recorded_on=day, data_type="steps", value={"countSum": str(count)})
        response = self.client.put(self.url, self.preferences, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["participants"][1]["steps"], None)

        CompetitionPreferences.objects.create(user=self.friend, share_progress=True)
        result = self.client.get(self.url).json()
        self.assertEqual(result["friends"], ["jordan"])
        self.assertEqual(result["step_goal"], 10000)
        self.assertEqual([person["steps"] for person in result["participants"]], [13000, 3000])

        Friendship.objects.all().delete()
        result = self.client.get(self.url).json()
        self.assertEqual(result["friends"], [])
        self.assertEqual(len(result["participants"]), 1)

    def test_extended_metrics_require_separate_opt_in_and_use_weekly_totals(self):
        today = timezone.localdate()
        for data_type, value in [
            ("active-energy-burned", {"kcalSum": 250.5}),
            ("exercise", {"sessions": [{"activeDuration": "1800s"}, {"activeDuration": "900s"}]}),
            ("sleep", {"sessions": [{"summary": {"minutesAsleep": "420"}}, {"summary": {"minutesAsleep": "30"}}]}),
            ("distance", {"millimetersSum": "3500000"}),
        ]:
            HealthRecord.objects.create(user=self.friend, recorded_on=today, data_type=data_type, value=value)
        preference = CompetitionPreferences.objects.create(user=self.friend, share_progress=True)
        self.client.put(self.url, self.preferences, format="json")
        person = next(item for item in self.client.get(self.url).json()["participants"] if item["username"] == "jordan")
        self.assertIsNone(person["sleep"])
        self.assertIsNone(person["workouts"])
        preference.share_extended_progress = True
        preference.save()
        result = self.client.put(self.url, {
            **self.preferences, "calorie_goal": 2000, "workout_goal": 200, "sleep_goal": 50,
            "distance_goal": 30, "share_extended_progress": True,
        }, format="json").json()
        person = next(item for item in result["participants"] if item["username"] == "jordan")
        self.assertEqual(person["calories"], 250.5)
        self.assertEqual(person["workouts"], 45)
        self.assertEqual(person["sleep"], 7.5)
        self.assertEqual(person["distance"], 3.5)
        self.assertEqual(result["workout_goal"], 200)
        self.assertTrue(result["share_extended_progress"])

    def test_daily_breakdown_checkin_counts_and_saved_view(self):
        today = timezone.localdate()
        HealthRecord.objects.create(user=self.user, recorded_on=today, data_type="steps", value={"countSum": "4200"})
        WorkoutCheckIn.objects.create(user=self.user, started_at=timezone.now(), posted_at=timezone.now())
        WorkoutCheckIn.objects.create(user=self.user, started_at=timezone.now())
        result = self.client.get(self.url).json()
        you = result["participants"][0]
        self.assertEqual(len(you["days"]), 7)
        self.assertEqual(you["days"][-1]["steps"], 4200)
        self.assertIsNone(you["days"][0]["steps"])
        self.assertEqual(you["check_ins"], 1)
        self.assertEqual(result["view"]["metric"], "overall")

        view = {"sections": ["feed", "leaderboard"], "feed_scope": "competitors", "metric": "steps"}
        bad = self.client.put(self.url, {**self.preferences, "view": {**view, "sections": ["nope"]}}, format="json")
        self.assertEqual(bad.status_code, 400)
        saved = self.client.put(self.url, {**self.preferences, "view": view}, format="json")
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.json()["view"], view)
        # Saving goals without a layout keeps the saved layout.
        self.client.put(self.url, self.preferences, format="json")
        self.assertEqual(self.client.get(self.url).json()["view"], view)

    def test_reject_unaccepted_friends_and_invalid_goal(self):
        self.assertEqual(self.client.put(self.url, {**self.preferences, "friends": ["maya"]}, format="json").status_code, 400)
        self.assertEqual(self.client.put(self.url, {**self.preferences, "step_goal": 0}, format="json").status_code, 400)

    def test_competition_requires_linked_health_and_completed_google_username(self):
        GoogleAccount.objects.create(user=self.user, subject="subject", needs_username=True)
        self.assertEqual(self.client.get(self.url).status_code, 403)
        GoogleAccount.objects.filter(user=self.user).update(needs_username=False)
        GoogleHealthConnection.objects.filter(user=self.user).delete()
        self.assertEqual(self.client.get(self.url).status_code, 403)

    def test_authentication_required(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 401)


class CompetitionSyncTests(TestCase):
    def setUp(self):
        cache.clear()
        User = get_user_model()
        self.user = User.objects.create_user(username="alex")
        self.sharing = User.objects.create_user(username="jordan")
        self.private = User.objects.create_user(username="sam")
        self.unselected = User.objects.create_user(username="riley")
        self.stranger = User.objects.create_user(username="maya")
        for person in (self.user, self.sharing, self.private, self.unselected, self.stranger):
            GoogleHealthConnection.objects.create(user=person, health_user_id=person.username, access_token_encrypted="unused")
        for friend in (self.sharing, self.private, self.unselected):
            Friendship.objects.create(requester=friend, recipient=self.user, status=Friendship.Status.ACCEPTED)
        CompetitionPreferences.objects.create(user=self.sharing, share_progress=True)
        CompetitionPreferences.objects.create(user=self.private, share_progress=False)
        CompetitionPreferences.objects.create(user=self.unselected, share_extended_progress=True)
        CompetitionPreferences.objects.create(user=self.stranger, share_progress=True)
        preferences = CompetitionPreferences.objects.create(user=self.user)
        preferences.friends.set([self.sharing, self.private, self.stranger])
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.url = reverse("competition-sync")

    def synced_users(self, sync):
        return [call.args[0].username for call in sync.call_args_list]

    @patch("health.competition.sync_daily_health", return_value=4)
    def test_syncs_the_user_and_only_competitors_who_share_back(self, sync):
        response = self.client.post(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {
            "synced_records": 4, "friends_synced": 1, "friends_recent": 0, "friends_failed": 0, "friends_deferred": 0,
        })
        self.assertEqual(self.synced_users(sync), ["alex", "jordan"])
        today = timezone.localdate()
        self.assertEqual(sync.call_args_list[0].args[1:], (today - timedelta(days=1), today))

    @patch("health.competition.sync_daily_health", return_value=0)
    def test_skips_competitors_synced_in_the_last_few_minutes(self, sync):
        note_synced(self.sharing)
        result = self.client.post(self.url).json()
        self.assertEqual((result["friends_synced"], result["friends_recent"]), (0, 1))
        self.assertEqual(self.synced_users(sync), ["alex"])

    def test_a_real_sync_marks_the_user_as_recently_synced(self):
        self.assertFalse(recently_synced(self.sharing))
        with patch("health.services.authorized_credentials"), patch("health.services.daily_rollup", return_value=[]), \
                patch("health.services.sleep_sessions", return_value=[]), patch("health.services.sync_exercise_sessions", return_value=0):
            sync_daily_health(self.sharing, timezone.localdate(), timezone.localdate())
        self.assertTrue(recently_synced(self.sharing))

    @patch("health.competition.sync_daily_health")
    def test_a_failing_competitor_does_not_fail_the_refresh(self, sync):
        def fake_sync(user, *_):
            if user == self.sharing:
                raise RuntimeError("Google is down")
            return 2
        sync.side_effect = fake_sync
        response = self.client.post(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual((response.json()["synced_records"], response.json()["friends_failed"]), (2, 1))

    @patch("health.competition.sync_daily_health", side_effect=ValueError("Google Health connection expired; reconnect the account"))
    def test_the_users_own_sync_error_is_reported(self, sync):
        response = self.client.post(self.url)
        self.assertEqual(response.status_code, 400)
        self.assertIn("reconnect", response.json()["error"])
        self.assertEqual(self.synced_users(sync), ["alex"])

    @patch("health.competition.FRIEND_SYNC_BUDGET_SECONDS", -1)
    @patch("health.competition.sync_daily_health", return_value=0)
    def test_competitors_left_after_the_time_budget_wait_for_the_next_refresh(self, sync):
        result = self.client.post(self.url).json()
        self.assertEqual((result["friends_synced"], result["friends_deferred"]), (0, 1))
        self.assertEqual(self.synced_users(sync), ["alex"])

    def test_requires_sign_in_and_linked_health(self):
        GoogleHealthConnection.objects.filter(user=self.user).delete()
        self.assertEqual(self.client.post(self.url).status_code, 403)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.post(self.url).status_code, 401)
