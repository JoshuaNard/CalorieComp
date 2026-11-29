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

User = get_user_model()


class FriendsApiTests(TestCase):
    def setUp(self):
        self.alex = User.objects.create_user(username="alex", password="a-long-password")
        self.jordan = User.objects.create_user(username="jordan", password="a-long-password")
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=self.alex).key}")

    def test_friend_requests_require_authentication(self):
        self.client.credentials()
        response = self.client.post(reverse("friend-requests"), {"username": "jordan"}, format="json")
        self.assertEqual(response.status_code, 401)

    def test_send_request_and_reject_missing_self_and_unknown_users(self):
        unknown = self.client.post(reverse("friend-requests"), {"username": "nobody"}, format="json")
        self_request = self.client.post(reverse("friend-requests"), {"username": "alex"}, format="json")
        sent = self.client.post(reverse("friend-requests"), {"username": "jordan"}, format="json")
        duplicate = self.client.post(reverse("friend-requests"), {"username": "jordan"}, format="json")
        self.assertEqual(unknown.status_code, 404)
        self.assertEqual(self_request.status_code, 400)
        self.assertEqual(sent.status_code, 201)
        self.assertEqual(duplicate.status_code, 409)

    def test_recipient_can_accept_and_list_friend_and_requester_cannot(self):
        friendship = Friendship.objects.create(requester=self.alex, recipient=self.jordan)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.get(user=self.alex).key}")
        denied = self.client.post(
            reverse("respond-friend-request", args=[friendship.id]), {"action": "accept"}, format="json"
        )
        self.assertEqual(denied.status_code, 404)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=self.jordan).key}")
        accepted = self.client.post(
            reverse("respond-friend-request", args=[friendship.id]), {"action": "accept"}, format="json"
        )
        self.assertEqual(accepted.json()["status"], "accepted")
        self.assertEqual(self.client.get(reverse("friends")).json()["friends"], [{"username": "alex"}])

    def test_reject_bad_action_and_decline_request(self):
        friendship = Friendship.objects.create(requester=self.alex, recipient=self.jordan)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=self.jordan).key}")
        bad = self.client.post(
            reverse("respond-friend-request", args=[friendship.id]), {"action": "maybe"}, format="json"
        )
        declined = self.client.post(
            reverse("respond-friend-request", args=[friendship.id]), {"action": "decline"}, format="json"
        )
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(declined.json()["status"], "declined")

    def test_request_lists_and_remove_friend(self):
        friendship = Friendship.objects.create(requester=self.alex, recipient=self.jordan)
        incoming = self.client.get(reverse("friend-requests"))
        self.assertEqual(incoming.json()["outgoing"][0]["username"], "jordan")
        friendship.status = Friendship.Status.ACCEPTED
        friendship.save()
        removed = self.client.delete(f"{reverse('friends')}?username=jordan")
        missing = self.client.delete(f"{reverse('friends')}?username=jordan")
        self.assertEqual(removed.status_code, 204)
        self.assertEqual(missing.status_code, 404)

    def test_declined_request_can_be_resent(self):
        Friendship.objects.create(
            requester=self.jordan,
            recipient=self.alex,
            status=Friendship.Status.DECLINED,
        )
        response = self.client.post(reverse("friend-requests"), {"username": "jordan"}, format="json")
        self.assertEqual(response.status_code, 201)
        friendship = Friendship.objects.get()
        self.assertEqual(friendship.requester, self.alex)
        self.assertEqual(friendship.status, Friendship.Status.PENDING)

