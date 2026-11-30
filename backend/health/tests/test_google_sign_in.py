from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from ..models import GoogleAccount
from ..services import decrypt_token


@override_settings(GOOGLE_HEALTH_CLIENT_ID="client-id", GOOGLE_HEALTH_CLIENT_SECRET="secret")
class GoogleSignInTests(TestCase):
    def start(self):
        response = self.client.post(reverse("google-sign-in-start"))
        params = parse_qs(urlparse(response.json()["authorization_url"]).query)
        self.assertIn("openid", params["scope"][0].split())
        self.assertIn("googlehealth.sleep.readonly", params["scope"][0])
        return params["state"][0], response.json()["verifier"]

    @patch("health.views.identity_for_access_token", return_value={"healthUserId": "health-id"})
    @patch("health.views.google_sign_in_identity", return_value={"sub": "google-subject", "email": "user@example.com"})
    @patch("health.views.exchange_authorization_code")
    def test_sign_in_connects_health_and_returns_existing_user_on_repeat(self, exchange, claims, identity):
        local_user = get_user_model().objects.create_user(username="local", email="user@example.com")
        exchange.return_value = SimpleNamespace(
            token="google-access", refresh_token="google-refresh", expiry=None, scopes=None,
        )

        for _ in range(2):
            state, verifier = self.start()
            callback_url = reverse("google-health-callback")
            self.assertEqual(APIClient().get(callback_url, {"state": state, "code": "code"}).status_code, 400)
            callback = self.client.get(callback_url, {"state": state, "code": "code"})
            self.assertRedirects(callback, "http://localhost:3000?google_sign_in=complete", fetch_redirect_response=False)

            finish_url = reverse("google-sign-in-finish")
            self.assertEqual(APIClient().post(finish_url, {"verifier": verifier}).status_code, 400)
            self.assertEqual(self.client.post(finish_url, {"verifier": "wrong"}).status_code, 400)
            finish = self.client.post(finish_url, {"verifier": verifier})
            self.assertEqual(finish.status_code, 200)
            self.assertEqual(self.client.post(finish_url, {"verifier": verifier}).status_code, 400)

        account = GoogleAccount.objects.get(subject="google-subject")
        self.assertNotEqual(account.user, local_user)
        self.assertEqual(Token.objects.get(key=finish.json()["token"]).user, account.user)
        self.assertEqual(decrypt_token(account.user.google_health_connection.refresh_token_encrypted), "google-refresh")
        self.assertEqual(get_user_model().objects.count(), 2)

    def test_denied_consent_returns_to_app_without_a_session_token(self):
        state, verifier = self.start()
        callback = self.client.get(reverse("google-health-callback"), {"state": state, "error": "access_denied"})
        self.assertRedirects(callback, "http://localhost:3000?google_sign_in=failed", fetch_redirect_response=False)
        self.assertEqual(self.client.post(reverse("google-sign-in-finish"), {"verifier": verifier}).status_code, 400)
