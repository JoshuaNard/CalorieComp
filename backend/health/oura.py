"""Connecting an Oura account: sign-in, token storage and refresh, and disconnecting."""
import base64
import hashlib
import logging
import secrets
from datetime import timedelta
from urllib.parse import urlencode

import requests
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from django.shortcuts import redirect
from django.utils import timezone
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from .models import OuraConnection
from .services import decrypt_token, encrypt_token

logger = logging.getLogger(__name__)

OURA_AUTH_URI = "https://cloud.ouraring.com/oauth/authorize"
OURA_TOKEN_URI = "https://api.ouraring.com/oauth/token"
OURA_REVOKE_URI = "https://api.ouraring.com/oauth/revoke"

SESSION_KEY = "oura_link"
LINK_SECONDS = 600
# Refresh a little early, so a token can't expire partway through a sync.
REFRESH_MARGIN = timedelta(minutes=5)


class OuraReconnectRequired(ValueError):
    pass


def build_authorization_url(state: str, verifier: str) -> str:
    # Without a scope, Oura asks for exactly the permissions the API application is registered for.
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).rstrip(b"=")
    return f"{OURA_AUTH_URI}?" + urlencode({
        "response_type": "code",
        "client_id": settings.OURA_CLIENT_ID,
        "redirect_uri": settings.OURA_REDIRECT_URI,
        "state": state,
        "code_challenge": challenge.decode("ascii"),
        "code_challenge_method": "S256",
    })


def _request_tokens(**params) -> dict:
    response = requests.post(
        OURA_TOKEN_URI,
        data={**params, "client_id": settings.OURA_CLIENT_ID, "client_secret": settings.OURA_CLIENT_SECRET},
        timeout=20,
    )
    response.raise_for_status()
    tokens = response.json()
    return {
        "access_token_encrypted": encrypt_token(tokens["access_token"]),
        "refresh_token_encrypted": encrypt_token(tokens["refresh_token"]),
        "token_expiry": timezone.now() + timedelta(seconds=int(tokens["expires_in"])),
    }


def exchange_authorization_code(code: str, verifier: str) -> dict:
    return _request_tokens(
        grant_type="authorization_code", code=code, redirect_uri=settings.OURA_REDIRECT_URI, code_verifier=verifier,
    )


def _refresh_rejected(exc: requests.HTTPError) -> bool:
    """Whether Oura refused the refresh token itself, rather than failing or refusing this app's credentials."""
    try:
        return exc.response.json().get("error") in ("invalid_grant", "invalid_token")
    except (AttributeError, ValueError):
        return False


def access_token_for(user) -> str:
    """A current access token, refreshed if needed.

    Oura's refresh tokens work only once. The row stays locked during a refresh so the API and the workout
    watcher can't both spend the same one, and the new tokens commit at once so a later error can't lose them.
    """
    with transaction.atomic(durable=True):
        connection = OuraConnection.objects.select_for_update().filter(user=user).first()
        if connection is None:
            raise ValueError("No Oura account is connected")
        if not connection.needs_reconnect:
            if connection.token_expiry > timezone.now() + REFRESH_MARGIN:
                return decrypt_token(connection.access_token_encrypted)
            try:
                tokens = _request_tokens(
                    grant_type="refresh_token", refresh_token=decrypt_token(connection.refresh_token_encrypted),
                )
            except requests.HTTPError as exc:
                if not _refresh_rejected(exc):
                    raise
                connection.needs_reconnect = True
                connection.save(update_fields=["needs_reconnect", "updated_at"])
            else:
                for field, value in tokens.items():
                    setattr(connection, field, value)
                connection.save(update_fields=[*tokens, "updated_at"])
                return decrypt_token(connection.access_token_encrypted)
    # Raised after the transaction, so needs_reconnect is saved.
    raise OuraReconnectRequired("Oura access expired. Reconnect your Oura account.")


def is_configured() -> bool:
    return bool(settings.OURA_CLIENT_ID and settings.OURA_CLIENT_SECRET)


def mark_token_rejected(user, token: str) -> bool:
    """Record that Oura refused this access token. False if it has since been replaced, so nothing is wrong."""
    with transaction.atomic():
        connection = OuraConnection.objects.select_for_update().filter(user=user).first()
        if connection is None or decrypt_token(connection.access_token_encrypted) != token:
            return False
        connection.needs_reconnect = True
        connection.save(update_fields=["needs_reconnect", "updated_at"])
        return True


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def oura_connect(request):
    if not is_configured():
        return Response({"error": "Oura is not configured"}, status=503)
    state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(48)
    # Kept in the browser's session, so a link started by one person can't be finished by another.
    request.session[SESSION_KEY] = {
        "state": state,
        "verifier": verifier,
        "user_id": request.user.pk,
        "expires": timezone.now().timestamp() + LINK_SECONDS,
    }
    return Response({"authorization_url": build_authorization_url(state, verifier)})


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def oura_callback(request):
    def finish(result):
        return redirect(f"{settings.WEB_APP_URL.rstrip('/')}?oura={result}")

    link = request.session.get(SESSION_KEY)
    state = request.query_params.get("state", "")
    if not link or not secrets.compare_digest(link["state"].encode(), state.encode()):
        return finish("expired")
    del request.session[SESSION_KEY]
    if link["expires"] <= timezone.now().timestamp():
        return finish("expired")
    if request.query_params.get("error") == "access_denied":
        return finish("denied")
    code = request.query_params.get("code")
    if not code:
        return finish("failed")
    try:
        tokens = exchange_authorization_code(code, link["verifier"])
    except (requests.RequestException, KeyError, TypeError, ValueError) as exc:
        logger.warning("Oura link failed (%s)", type(exc).__name__)
        return finish("failed")
    with transaction.atomic():
        # The account may have been deleted or disabled while Oura's page was open.
        user = get_user_model().objects.filter(pk=link["user_id"], is_active=True).first()
        if user is None:
            return finish("failed")
        OuraConnection.objects.update_or_create(user=user, defaults={**tokens, "needs_reconnect": False})
    return finish("connected")


@api_view(["GET", "DELETE"])
@permission_classes([IsAuthenticated])
def oura_connection(request):
    connection = OuraConnection.objects.filter(user=request.user).first()
    if request.method == "DELETE":
        if connection is not None:
            _revoke(request.user)
            OuraConnection.objects.filter(user=request.user).delete()
        return Response(status=204)
    if connection is None:
        return Response({"available": is_configured(), "connected": False})
    return Response({
        "available": is_configured(),
        "connected": True,
        "needs_reconnect": connection.needs_reconnect,
        "connected_at": connection.created_at,
    })


def _revoke(user) -> None:
    """Ask Oura to revoke access. Disconnecting still goes ahead if it can't, because the tokens are deleted."""
    try:
        response = requests.get(OURA_REVOKE_URI, params={"access_token": access_token_for(user)}, timeout=20)
        response.raise_for_status()
    except (requests.RequestException, KeyError, TypeError, ValueError) as exc:
        # The error's message can contain the token, so only its type is logged.
        logger.warning("Revoking Oura access failed (%s)", type(exc).__name__)
