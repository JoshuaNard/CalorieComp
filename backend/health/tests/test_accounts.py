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


class AccountApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_registration_creates_user_and_returns_token(self):
        response = self.client.post(
            reverse("register"),
            {"username": "jordan", "password": "a-long-password", "email": "j@example.com"},
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        self.assertTrue(Token.objects.filter(user__username="jordan").exists())
        self.assertIn("token", response.json())

    def test_registration_requires_fields_and_minimum_password(self):
        empty = self.client.post(reverse("register"), {}, format="json")
        short = self.client.post(
            reverse("register"), {"username": "j", "password": "short"}, format="json"
        )
        self.assertEqual(empty.status_code, 400)
        self.assertEqual(short.status_code, 400)
        self.assertEqual(User.objects.count(), 0)

    def test_registration_rejects_existing_username(self):
        User.objects.create_user(username="jordan", password="a-long-password")
        response = self.client.post(
            reverse("register"),
            {"username": "jordan", "password": "another-long-password"},
            format="json",
        )
        self.assertEqual(response.status_code, 409)

    def test_login_returns_existing_token_and_rejects_bad_credentials(self):
        user = User.objects.create_user(username="jordan", password="a-long-password")
        token = Token.objects.create(user=user)
        response = self.client.post(
            reverse("api-login"),
            {"username": "jordan", "password": "a-long-password"},
            format="json",
        )
        denied = self.client.post(
            reverse("api-login"),
            {"username": "jordan", "password": "wrong"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["token"], token.key)
        self.assertEqual(denied.status_code, 401)

    def test_current_user_requires_token_and_returns_signed_in_user(self):
        user = User.objects.create_user(username="jordan", password="a-long-password")
        denied = self.client.get(reverse("current-user"))
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=user).key}")
        allowed = self.client.get(reverse("current-user"))
        self.assertEqual(denied.status_code, 401)
        self.assertEqual(allowed.json()["username"], "jordan")

    def test_logout_revokes_token(self):
        user = User.objects.create_user(username="jordan", password="a-long-password")
        token = Token.objects.create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
        response = self.client.post(reverse("api-logout"))
        self.assertEqual(response.status_code, 204)
        self.assertFalse(Token.objects.filter(user=user).exists())

