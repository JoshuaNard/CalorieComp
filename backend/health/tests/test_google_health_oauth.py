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

from ..models import Friendship, GoogleAccount, GoogleHealthConnection, HealthRecord, OAuthState
from ..services import decrypt_token, encrypt_token

User = get_user_model()


class GoogleHealthOAuthTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="jordan", password="a-long-password")
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=self.user).key}")

    @override_settings(GOOGLE_HEALTH_CLIENT_ID="client-id", GOOGLE_HEALTH_CLIENT_SECRET="secret")
    def test_connect_creates_hashed_short_lived_state_and_authorization_url(self):
        response = self.client.get(reverse("google-health-connect"))
        self.assertEqual(response.status_code, 200)
        url = response.json()["authorization_url"]
        params = parse_qs(urlparse(url).query)
        state = params["state"][0]
        self.assertEqual(params["client_id"], ["client-id"])
        self.assertEqual(params["access_type"], ["offline"])
        self.assertTrue(OAuthState.objects.filter(
            user=self.user,
            state_hash=hashlib.sha256(state.encode()).hexdigest(),
        ).exists())
        self.assertNotEqual(OAuthState.objects.get().state_hash, state)

    def test_connect_requires_authentication(self):
        self.client.credentials()
        response = self.client.get(reverse("google-health-connect"))
        self.assertEqual(response.status_code, 401)

    @override_settings(GOOGLE_HEALTH_CLIENT_ID="", GOOGLE_HEALTH_CLIENT_SECRET="")
    def test_connect_requires_google_oauth_configuration(self):
        response = self.client.get(reverse("google-health-connect"))
        self.assertEqual(response.status_code, 503)

    def test_callback_rejects_missing_or_invalid_state(self):
        missing = self.client.get(reverse("google-health-callback"))
        invalid = self.client.get(reverse("google-health-callback"), {"code": "code", "state": "bad"})
        self.assertEqual(missing.status_code, 400)
        self.assertEqual(invalid.status_code, 400)

    def test_callback_rejects_provider_denial(self):
        response = self.client.get(reverse("google-health-callback"), {"error": "access_denied"})
        self.assertEqual(response.status_code, 400)

    @patch("health.views.google_sign_in_identity", return_value={"sub": "google-subject"})
    @patch("health.views.identity_for_access_token")
    @patch("health.views.exchange_authorization_code")
    def test_callback_exchanges_code_and_stores_encrypted_credentials(self, exchange, identity, claims):
        state = "random-state"
        OAuthState.objects.create(
            user=self.user,
            state_hash=hashlib.sha256(state.encode()).hexdigest(),
            expires_at=timezone.now() + timedelta(minutes=5),
        )
        exchange.return_value = SimpleNamespace(
            token="access-secret",
            refresh_token="refresh-secret",
            expiry=timezone.now() + timedelta(hours=1),
            scopes=["scope-a"],
        )
        identity.return_value = {"healthUserId": "health-123", "legacyUserId": "fitbit-123"}
        response = self.client.get(
            reverse("google-health-callback"), {"code": "auth-code", "state": state}
        )
        self.assertEqual(response.status_code, 302)
        exchange.assert_called_once_with("auth-code", state, sign_in=True)
        identity.assert_called_once_with("access-secret")
        connection = GoogleHealthConnection.objects.get(user=self.user)
        self.assertNotEqual(connection.access_token_encrypted, "access-secret")
        self.assertNotEqual(connection.refresh_token_encrypted, "refresh-secret")
        self.assertEqual(decrypt_token(connection.access_token_encrypted), "access-secret")
        self.assertEqual(response["Location"], "http://localhost:3000?google_health=connected")
        self.assertFalse(OAuthState.objects.exists())
        self.assertEqual(GoogleAccount.objects.get(subject="google-subject").user, self.user)

    def test_cancelled_link_returns_to_account_setup(self):
        state = "cancelled-state"
        OAuthState.objects.create(user=self.user, state_hash=hashlib.sha256(state.encode()).hexdigest(),
                                  expires_at=timezone.now() + timedelta(minutes=5))
        response = self.client.get(reverse("google-health-callback"), {"state": state, "error": "access_denied"})
        self.assertEqual(response["Location"], "http://localhost:3000?google_health=denied")
        self.assertFalse(OAuthState.objects.exists())

    @patch("health.views.google_sign_in_identity", return_value={"sub": "already-linked"})
    @patch("health.views.identity_for_access_token", return_value={"healthUserId": "existing-health"})
    @patch("health.views.exchange_authorization_code")
    def test_cannot_link_a_google_identity_owned_by_another_account(self, exchange, identity, claims):
        other = User.objects.create_user(username="other")
        GoogleAccount.objects.create(user=other, subject="already-linked")
        state = "conflicting-state"
        OAuthState.objects.create(user=self.user, state_hash=hashlib.sha256(state.encode()).hexdigest(),
                                  expires_at=timezone.now() + timedelta(minutes=5))
        response = self.client.get(reverse("google-health-callback"), {"state": state, "code": "auth-code"})
        self.assertEqual(response["Location"], "http://localhost:3000?google_health=account_conflict")
        self.assertFalse(GoogleHealthConnection.objects.filter(user=self.user).exists())

    def test_callback_rejects_expired_state(self):
        state = "expired-state"
        OAuthState.objects.create(
            user=self.user,
            state_hash=hashlib.sha256(state.encode()).hexdigest(),
            expires_at=timezone.now() - timedelta(seconds=1),
        )
        response = self.client.get(
            reverse("google-health-callback"), {"code": "auth-code", "state": state}
        )
        self.assertEqual(response.status_code, 400)

    def test_connection_status_only_exposes_connection_metadata(self):
        disconnected = self.client.get(reverse("google-health-status"))
        self.assertEqual(disconnected.json(), {"connected": False})
        GoogleHealthConnection.objects.create(
            user=self.user,
            health_user_id="health-id",
            access_token_encrypted=encrypt_token("secret"),
            granted_scopes=["scope-a"],
        )
        connected = self.client.get(reverse("google-health-status"))
        self.assertEqual(connected.json()["connected"], True)
        self.assertNotIn("token", connected.json())

