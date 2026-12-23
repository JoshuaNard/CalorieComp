from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.urls import reverse
from requests import HTTPError, Response
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from ..models import GoogleAccount, GoogleHealthConnection
from ..services import GoogleScopeDenied, decrypt_token, exchange_authorization_code, sign_in_scopes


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
        self.assertTrue(account.needs_username)
        self.assertEqual(Token.objects.get(key=finish.json()["token"]).user, account.user)
        self.assertEqual(decrypt_token(account.user.google_health_connection.refresh_token_encrypted), "google-refresh")
        self.assertEqual(get_user_model().objects.count(), 2)

    @patch("health.views.identity_for_access_token", return_value={"healthUserId": "linked-health"})
    @patch("health.views.google_sign_in_identity", return_value={"sub": "google-subject"})
    @patch("health.views.exchange_authorization_code")
    def test_google_sign_in_reuses_a_previously_linked_local_account(self, exchange, claims, identity):
        user = get_user_model().objects.create_user(username="jordan")
        GoogleHealthConnection.objects.create(user=user, health_user_id="linked-health", access_token_encrypted="previous")
        exchange.return_value = SimpleNamespace(token="google-access", refresh_token="google-refresh", expiry=None, scopes=None)
        state, verifier = self.start()
        self.client.get(reverse("google-health-callback"), {"state": state, "code": "code"})
        response = self.client.post(reverse("google-sign-in-finish"), {"verifier": verifier})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(Token.objects.get(key=response.json()["token"]).user, user)
        self.assertFalse(GoogleAccount.objects.get(user=user).needs_username)
        self.assertEqual(get_user_model().objects.count(), 1)

    def test_denied_consent_returns_to_app_without_a_session_token(self):
        state, verifier = self.start()
        callback = self.client.get(reverse("google-health-callback"), {"state": state, "error": "access_denied"})
        self.assertRedirects(callback, "http://localhost:3000?google_sign_in=denied", fetch_redirect_response=False)
        self.assertEqual(self.client.post(reverse("google-sign-in-finish"), {"verifier": verifier}).status_code, 400)

    @patch("health.views.google_sign_in_identity", return_value={"sub": "google-subject"})
    @patch("health.views.exchange_authorization_code", return_value=SimpleNamespace(token="google-access"))
    @patch("health.views.identity_for_access_token")
    def test_health_api_permission_failure_is_distinct_from_oauth_failure(self, identity, exchange, claims):
        response = Response()
        response.status_code = 403
        identity.side_effect = HTTPError("upstream detail", response=response)
        state, _ = self.start()
        with self.assertLogs("health.views", level="WARNING") as logs:
            callback = self.client.get(reverse("google-health-callback"), {"state": state, "code": "code"})
        self.assertRedirects(callback, "http://localhost:3000?google_sign_in=health_access", fetch_redirect_response=False)
        self.assertNotIn("upstream detail", str(logs.output))
        self.assertFalse(GoogleAccount.objects.exists())

    @patch("health.views.google_sign_in_identity", return_value={"sub": "google-subject"})
    @patch("health.views.exchange_authorization_code", return_value=SimpleNamespace(token="google-access"))
    @patch("health.views.identity_for_access_token")
    def test_unlinked_google_health_account_gets_profile_setup_message(self, identity, exchange, claims):
        response = Response()
        response.status_code = 400
        with patch.object(response, "json", return_value={"error": {"details": [{"reason": "ACCOUNT_NOT_LINKED"}]}}):
            identity.side_effect = HTTPError("upstream detail", response=response)
            state, _ = self.start()
            with self.assertLogs("health.views", level="WARNING"):
                callback = self.client.get(reverse("google-health-callback"), {"state": state, "code": "code"})
        self.assertRedirects(callback, "http://localhost:3000?google_sign_in=health_profile", fetch_redirect_response=False)
        self.assertFalse(GoogleAccount.objects.exists())

    @patch("health.services.Flow.from_client_config")
    def test_oauth_allows_additional_scopes_but_requires_requested_scopes(self, flow_factory):
        flow = flow_factory.return_value
        required_scopes = sign_in_scopes()
        warning = Warning("OAuthlib scope change")
        warning.new_scope = {*required_scopes, "additional-scope"}
        warning.token = {"scope": list(warning.new_scope)}
        flow.fetch_token.side_effect = warning
        self.assertEqual(exchange_authorization_code("code", "state", sign_in=True), flow.credentials)
        self.assertEqual(flow.oauth2session.token, warning.token)

        warning.new_scope.remove(required_scopes[-1])
        with self.assertRaises(GoogleScopeDenied):
            exchange_authorization_code("code", "state", sign_in=True)
