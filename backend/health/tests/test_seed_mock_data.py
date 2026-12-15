from datetime import timedelta
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from ..models import Friendship, GoogleHealthConnection, HealthRecord


class SeedMockDataTests(TestCase):
    @override_settings(DEBUG=True)
    def test_seed_is_repeatable_and_exposes_only_the_signed_in_demo_users_records(self):
        for _ in range(2):
            call_command("seed_mock_data", stdout=StringIO())

        self.assertEqual(HealthRecord.objects.count(), 84)
        self.assertEqual(Friendship.objects.count(), 2)
        self.assertFalse(GoogleHealthConnection.objects.exists())

        user = get_user_model().objects.get(username="demo-josh")
        login = self.client.post(reverse("api-login"), {
            "username": user.username,
            "password": "caloriecomp-local-demo",
        })
        self.assertEqual(login.status_code, 200)
        headers = {"HTTP_AUTHORIZATION": f'Token {login.json()["token"]}'}
        status = self.client.get(reverse("google-health-status"), **headers)
        self.assertEqual(status.json(), {"connected": False, "mock_data": True})

        today = timezone.now().date()
        response = self.client.get(reverse("health-data"), {
            "start": (today - timedelta(days=6)).isoformat(),
            "end": today.isoformat(),
        }, **headers)
        records = response.json()["results"]
        self.assertEqual(len(records), 28)
        self.assertEqual({record["source"] for record in records}, {"mock"})
        self.assertEqual({record["type"] for record in records}, {"steps", "distance", "active-energy-burned", "sleep"})
