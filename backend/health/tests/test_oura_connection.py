import base64
import hashlib
from datetime import timedelta
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlparse

import requests
from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from ..management.commands.watch_workouts import sync_everyone
from ..models import GoogleHealthConnection, OuraConnection
from ..oura import OuraReconnectRequired, access_token_for
from ..services import decrypt_token, encrypt_token, sync_daily_health

User = get_user_model()


def oura_response(body, status=200):
    response = Mock(status_code=status)
    response.json.return_value = body
    if status >= 400:
        response.raise_for_status.side_effect = requests.HTTPError(response=response)
    return response


NEW_TOKENS = {"token_type": "bearer", "access_token": "new-access", "refresh_token": "new-refresh", "expires_in": 86400}


@override_settings(OURA_CLIENT_ID="client-id", OURA_CLIENT_SECRET="client-secret", WEB_APP_URL="http://localhost:3000/")
class OuraConnectionTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="jordan", password="a-long-password")
        self.client = self.signed_in(self.user)

    def signed_in(self, user):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=user).key}")
        return client

    def start(self):
        response = self.client.post(reverse("oura-connect"))
        self.assertEqual(response.status_code, 200)
        return {key: value[0] for key, value in parse_qs(urlparse(response.json()["authorization_url"]).query).items()}

    def callback(self, client=None, **params):
        return (client or self.client).get(reverse("oura-callback"), params)["Location"]

    def connect(self, *, expires_in=timedelta(days=1), **fields):
        return OuraConnection.objects.create(
            user=self.user, access_token_encrypted=encrypt_token("old-access"),
            refresh_token_encrypted=encrypt_token("old-refresh"), token_expiry=timezone.now() + expires_in, **fields,
        )

    @patch("health.oura.requests.post")
    def test_linking_stores_encrypted_tokens(self, post):
        post.return_value = oura_response(NEW_TOKENS)
        params = self.start()
        self.assertEqual(params["scope"], "daily heartrate workout")
        self.assertEqual(self.callback(code="code", state=params["state"]), "http://localhost:3000?oura=connected")

        sent = post.call_args.kwargs["data"]
        challenge = base64.urlsafe_b64encode(hashlib.sha256(sent["code_verifier"].encode()).digest()).decode().rstrip("=")
        self.assertEqual(challenge, params["code_challenge"])
        self.assertEqual(sent["redirect_uri"], params["redirect_uri"])
        connection = OuraConnection.objects.get(user=self.user)
        self.assertNotIn("new-", connection.access_token_encrypted + connection.refresh_token_encrypted)
        self.assertEqual(decrypt_token(connection.access_token_encrypted), "new-access")
        self.assertEqual(decrypt_token(connection.refresh_token_encrypted), "new-refresh")

    @patch("health.oura.requests.post")
    def test_another_browser_cannot_finish_the_link(self, post):
        state = self.start()["state"]
        other = self.signed_in(User.objects.create_user(username="other"))
        self.assertEqual(self.callback(other, code="code", state=state), "http://localhost:3000?oura=expired")
        post.assert_not_called()

    @patch("health.oura.requests.post")
    def test_a_link_works_once_and_rejects_the_wrong_state(self, post):
        post.return_value = oura_response(NEW_TOKENS)
        state = self.start()["state"]
        self.assertTrue(self.callback(code="code", state="wrong").endswith("?oura=expired"))
        self.assertTrue(self.callback(code="code", state=state).endswith("?oura=connected"))
        self.assertTrue(self.callback(code="code", state=state).endswith("?oura=expired"))
        self.assertEqual(post.call_count, 1)

    @patch("health.oura.requests.post")
    def test_a_link_expires(self, post):
        state = self.start()["state"]
        with patch("health.oura.timezone.now", return_value=timezone.now() + timedelta(minutes=11)):
            self.assertTrue(self.callback(code="code", state=state).endswith("?oura=expired"))
        post.assert_not_called()

    def test_denied_link(self):
        state = self.start()["state"]
        self.assertTrue(self.callback(error="access_denied", state=state).endswith("?oura=denied"))
        self.assertFalse(OuraConnection.objects.exists())

    @patch("health.oura.requests.post")
    def test_failed_exchange_keeps_the_existing_connection(self, post):
        self.connect()
        for response in (oura_response({"error": "invalid_grant"}, 400), oura_response({"access_token": "partial"})):
            post.return_value = response
            self.assertTrue(self.callback(code="code", state=self.start()["state"]).endswith("?oura=failed"))
        self.assertEqual(access_token_for(self.user), "old-access")

    @patch("health.oura.requests.post")
    def test_disabled_account_cannot_finish_the_link(self, post):
        post.return_value = oura_response(NEW_TOKENS)
        state = self.start()["state"]
        User.objects.filter(pk=self.user.pk).update(is_active=False)
        self.assertTrue(self.callback(code="code", state=state).endswith("?oura=failed"))
        self.assertFalse(OuraConnection.objects.exists())

    @override_settings(OURA_CLIENT_SECRET="")
    def test_connect_requires_configuration(self):
        self.assertFalse(self.client.get(reverse("oura-connection")).json()["available"])
        self.assertEqual(self.client.post(reverse("oura-connect")).status_code, 503)

    def test_endpoints_require_sign_in(self):
        self.client.credentials()
        self.assertEqual(self.client.post(reverse("oura-connect")).status_code, 401)
        self.assertEqual(self.client.get(reverse("oura-connection")).status_code, 401)
        self.assertEqual(self.client.delete(reverse("oura-connection")).status_code, 401)

    @patch("health.oura.requests.post")
    def test_refresh_replaces_both_tokens(self, post):
        self.connect(expires_in=timedelta(minutes=1))
        post.return_value = oura_response(NEW_TOKENS)
        self.assertEqual(access_token_for(self.user), "new-access")
        self.assertEqual(post.call_args.kwargs["data"]["refresh_token"], "old-refresh")
        self.assertEqual(access_token_for(self.user), "new-access")
        self.assertEqual(post.call_count, 1)
        self.assertEqual(decrypt_token(OuraConnection.objects.get().refresh_token_encrypted), "new-refresh")

    @patch("health.oura.requests.post")
    def test_rejected_refresh_asks_to_reconnect_and_stops_retrying(self, post):
        self.connect(expires_in=-timedelta(days=1))
        post.return_value = oura_response({"error": "invalid_grant"}, 400)
        for _ in range(2):
            with self.assertRaises(OuraReconnectRequired):
                access_token_for(self.user)
        self.assertEqual(post.call_count, 1)
        self.assertTrue(self.client.get(reverse("oura-connection")).json()["needs_reconnect"])

        post.return_value = oura_response(NEW_TOKENS)
        self.callback(code="code", state=self.start()["state"])
        self.assertEqual(access_token_for(self.user), "new-access")

    @patch("health.oura.requests.post")
    def test_an_outage_or_bad_app_credentials_do_not_ask_to_reconnect(self, post):
        self.connect(expires_in=-timedelta(days=1))
        for response in (oura_response({}, 503), oura_response({"error": "invalid_client"}, 401)):
            post.return_value = response
            with self.assertRaises(requests.HTTPError):
                access_token_for(self.user)
        self.assertFalse(OuraConnection.objects.get().needs_reconnect)

    def test_status_does_not_expose_tokens(self):
        self.assertEqual(self.client.get(reverse("oura-connection")).json(), {"available": True, "connected": False})
        self.connect()
        body = self.client.get(reverse("oura-connection")).json()
        self.assertEqual(set(body), {"available", "connected", "needs_reconnect", "connected_at"})

    @patch("health.oura.requests.get")
    def test_disconnect_revokes_and_deletes(self, get):
        get.return_value = oura_response({})
        self.connect()
        self.assertEqual(self.client.delete(reverse("oura-connection")).status_code, 204)
        self.assertEqual(get.call_args.kwargs["params"], {"access_token": "old-access"})
        self.assertFalse(OuraConnection.objects.exists())
        self.assertEqual(self.client.delete(reverse("oura-connection")).status_code, 204)

    @patch("health.oura.requests.get", side_effect=requests.ConnectionError("url with old-access"))
    def test_disconnect_works_when_oura_is_down_without_logging_the_token(self, get):
        self.connect()
        with self.assertLogs("health.oura", "WARNING") as logs:
            self.assertEqual(self.client.delete(reverse("oura-connection")).status_code, 204)
        self.assertNotIn("old-access", "".join(logs.output))
        self.assertFalse(OuraConnection.objects.exists())

    def test_oura_alone_opens_the_workspace(self):
        self.assertEqual(self.client.get(reverse("competition")).status_code, 403)
        self.connect()
        self.assertEqual(self.client.get(reverse("competition")).status_code, 200)

    @patch("health.management.commands.watch_workouts.sync_daily_health")
    def test_oura_replaces_google_health_until_disconnected(self, sync):
        scope = "https://www.googleapis.com/auth/googlehealth.sleep.readonly"
        GoogleHealthConnection.objects.create(
            user=self.user, health_user_id="health", access_token_encrypted="unused", granted_scopes=[scope],
        )

        def google_metrics():
            catalog = self.client.get("/api/health-dashboard/").json()["catalog"]
            return [metric["id"] for metric in catalog if metric["available"]]

        self.assertIn("sleep", google_metrics())
        connection = self.connect()
        sync_everyone()
        sync.assert_not_called()
        self.assertEqual(google_metrics(), [])
        today = timezone.localdate()
        with self.assertRaisesMessage(ValueError, "No Google Health account is connected"):
            sync_daily_health(self.user, today, today)

        connection.delete()
        sync_everyone()
        sync.assert_called_once()
