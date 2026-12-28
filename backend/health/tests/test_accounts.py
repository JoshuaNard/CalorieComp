import hashlib
from datetime import date, timedelta
from types import SimpleNamespace
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlparse

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from ..throttles import LoginThrottle
from ..models import Friendship, GoogleAccount, GoogleHealthConnection, HealthRecord, OAuthState

User = get_user_model()


class AccountApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        cache.clear()

    @override_settings(SIGNUP_INVITE_CODE="friends-2027")
    def test_registration_requires_the_invite_code_when_one_is_set(self):
        details = {"username": "jordan", "password": "a-long-password"}
        missing = self.client.post(reverse("register"), details, format="json")
        wrong = self.client.post(reverse("register"), {**details, "invite_code": "guess"}, format="json")
        self.assertEqual(missing.status_code, 403)
        self.assertEqual(wrong.status_code, 403)
        self.assertFalse(User.objects.filter(username="jordan").exists())
        created = self.client.post(reverse("register"), {**details, "invite_code": " friends-2027 "}, format="json")
        self.assertEqual(created.status_code, 201)

    def test_repeated_login_attempts_for_one_account_are_throttled(self):
        User.objects.create_user(username="jordan", password="a-long-password")
        with patch.object(LoginThrottle, "rate", "3/hour", create=True):
            attempts = [self.client.post(reverse("api-login"), {"username": "Jordan", "password": "wrong"}, format="json")
                        for _ in range(3)]
            blocked = self.client.post(reverse("api-login"), {"username": "jordan", "password": "a-long-password"},
                                       format="json")
            other = self.client.post(reverse("api-login"), {"username": "sam", "password": "wrong"}, format="json")
        self.assertEqual([item.status_code for item in attempts], [401, 401, 401])
        self.assertEqual(blocked.status_code, 429)
        self.assertEqual(other.status_code, 401)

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

    def test_profile_updates_personal_details_and_supports_clearing_optional_fields(self):
        user = User.objects.create_user(username="jordan", email="old@example.com")
        other = User.objects.create_user(username="alex")
        self.client.force_authenticate(user)
        self.assertIsNone(self.client.get(reverse("current-user")).json()["height_cm"])
        data = {
            "first_name": "Jordan", "last_name": "Lee", "email": "new@example.com",
            "birth_date": "1995-04-15", "height_cm": 178.5, "weight_kg": 72.25,
        }
        response = self.client.patch(reverse("current-user"), data, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {
            "username": "jordan", "needs_username": False, "has_password": False, "theme": "system", **data,
        })
        self.assertEqual(self.client.get(reverse("current-user")).json(), response.json())
        response = self.client.patch(reverse("current-user"), {"weight_kg": None}, format="json")
        self.assertIsNone(response.json()["weight_kg"])
        self.assertEqual(response.json()["height_cm"], 178.5)
        self.client.force_authenticate(other)
        self.assertIsNone(self.client.get(reverse("current-user")).json()["birth_date"])

    def test_theme_preference_is_saved_and_validated(self):
        user = User.objects.create_user(username="jordan")
        self.client.force_authenticate(user)
        self.assertEqual(self.client.get(reverse("current-user")).json()["theme"], "system")
        response = self.client.patch(reverse("current-user"), {"theme": "dark"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["theme"], "dark")
        self.assertEqual(self.client.patch(reverse("current-user"), {"height_cm": 180}, format="json").json()["theme"], "dark")
        self.assertEqual(self.client.patch(reverse("current-user"), {"theme": "neon"}, format="json").status_code, 400)
        self.assertEqual(self.client.get(reverse("current-user")).json()["theme"], "dark")

    def test_invalid_profile_updates_preserve_existing_information(self):
        user = User.objects.create_user(username="jordan", first_name="Jordan")
        self.client.force_authenticate(user)
        response = self.client.patch(reverse("current-user"), {
            "first_name": "Changed", "birth_date": (timezone.localdate() + timedelta(days=1)).isoformat(),
        }, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.client.get(reverse("current-user")).json()["first_name"], "Jordan")
        self.assertEqual(self.client.patch(reverse("current-user"), {"height_cm": -20}, format="json").status_code, 400)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.patch(reverse("current-user"), {"first_name": "Other"}, format="json").status_code, 401)

    def test_google_user_can_claim_username_once(self):
        user = User.objects.create_user(username="google-123456abcdef")
        GoogleAccount.objects.create(user=user, subject="subject", needs_username=True)
        User.objects.create_user(username="taken")
        self.client.force_authenticate(user)
        self.assertTrue(self.client.get(reverse("current-user")).json()["needs_username"])
        self.assertEqual(self.client.patch(reverse("current-user"), {"username": "taken"}, format="json").status_code, 409)
        result = self.client.patch(reverse("current-user"), {"username": "jordan"}, format="json")
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json()["username"], "jordan")
        self.assertFalse(result.json()["needs_username"])
        self.assertEqual(self.client.patch(reverse("current-user"), {"username": "another"}, format="json").status_code, 400)

    def test_google_account_can_set_a_password_and_then_sign_in_with_it(self):
        user = User.objects.create_user(username="maya")
        GoogleAccount.objects.create(subject="google-maya", user=user)
        self.client.force_authenticate(user)
        self.assertFalse(self.client.get(reverse("current-user")).json()["has_password"])
        hint = APIClient().post(reverse("api-login"), {"username": "maya", "password": "anything-long"}, format="json")
        self.assertEqual(hint.status_code, 401)
        self.assertIn("signs in with Google", hint.json()["error"])

        short = self.client.post(reverse("set-password"), {"new_password": "short"}, format="json")
        self.assertEqual(short.status_code, 400)
        created = self.client.post(reverse("set-password"), {"new_password": "a-long-password"}, format="json")
        self.assertEqual(created.json(), {"has_password": True})
        self.assertTrue(self.client.get(reverse("current-user")).json()["has_password"])
        login = APIClient().post(reverse("api-login"), {"username": "maya", "password": "a-long-password"}, format="json")
        self.assertEqual(login.status_code, 200)

    def test_changing_an_existing_password_requires_the_current_one(self):
        user = User.objects.create_user(username="jordan", password="a-long-password")
        self.client.force_authenticate(user)
        missing = self.client.post(reverse("set-password"), {"new_password": "another-long-one"}, format="json")
        wrong = self.client.post(reverse("set-password"), {"current_password": "nope", "new_password": "another-long-one"},
                                 format="json")
        self.assertEqual([missing.status_code, wrong.status_code], [400, 400])
        changed = self.client.post(reverse("set-password"),
                                   {"current_password": "a-long-password", "new_password": "another-long-one"}, format="json")
        self.assertEqual(changed.status_code, 200)
        user.refresh_from_db()
        self.assertTrue(user.check_password("another-long-one"))
        wrong_login = APIClient().post(reverse("api-login"), {"username": "jordan", "password": "bad"}, format="json")
        self.assertEqual(wrong_login.json()["error"], "invalid username or password")

    def test_logout_revokes_token(self):
        user = User.objects.create_user(username="jordan", password="a-long-password")
        token = Token.objects.create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
        response = self.client.post(reverse("api-logout"))
        self.assertEqual(response.status_code, 204)
        self.assertFalse(Token.objects.filter(user=user).exists())

