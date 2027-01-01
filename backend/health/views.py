from datetime import date, timedelta
from functools import wraps
import hashlib
import logging
import secrets

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.hashers import UNUSABLE_PASSWORD_PREFIX
from django.http import JsonResponse
from django.shortcuts import redirect
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone
from django.views.decorators.http import require_GET
from requests import HTTPError, RequestException
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.decorators import api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from .throttles import LoginThrottle, SignupThrottle
from .models import Friendship, GoogleAccount, GoogleHealthConnection, HealthRecord, OAuthState
from .services import (
    GoogleScopeDenied,
    build_authorization_url,
    exchange_authorization_code,
    google_sign_in_identity,
    identity_for_access_token,
    save_connection,
    serialize_record,
    catch_up_start,
    sync_daily_health,
)


logger = logging.getLogger(__name__)

def friendship_pair_query(first_user, second_user):
    return Q(requester=first_user, recipient=second_user) | Q(
        requester=second_user, recipient=first_user
    )


def _api_errors(view):
    @wraps(view)
    def wrapped(request, *args, **kwargs):
        try:
            return view(request, *args, **kwargs)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception:
            return Response(
                {"error": "The health data request failed. Try again shortly."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

    return wrapped


@require_GET
def health_check(request):
    """Readiness check for the API and its configured database."""
    from django.db import connection

    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
    except Exception:
        return JsonResponse({"status": "unavailable", "database": "unavailable"}, status=503)
    return JsonResponse({"status": "ok", "database": "ok"})


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([SignupThrottle])
def register(request):
    username = request.data.get("username", "").strip()
    password = request.data.get("password", "")
    email = request.data.get("email", "").strip()
    invite = request.data.get("invite_code", "")
    if settings.SIGNUP_INVITE_CODE and not (
        isinstance(invite, str) and secrets.compare_digest(invite.strip().encode(), settings.SIGNUP_INVITE_CODE.encode())
    ):
        return Response({"error": "Enter the invite code you were given to create an account."}, status=403)
    if not username or not password:
        return Response({"error": "username and password are required"}, status=400)
    if len(password) < 10:
        return Response({"error": "password must be at least 10 characters"}, status=400)
    User = get_user_model()
    if User.objects.filter(username=username).exists():
        return Response({"error": "username is already taken"}, status=409)
    user = User.objects.create_user(username=username, password=password, email=email)
    token = Token.objects.create(user=user)
    return Response({"token": token.key, "username": user.username}, status=201)


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([LoginThrottle])
def api_login(request):
    username = request.data.get("username", "").strip()
    password = request.data.get("password", "")
    user = authenticate(request, username=username, password=password)
    if user is None:
        google_only = get_user_model().objects.filter(
            username=username, is_active=True, password__startswith=UNUSABLE_PASSWORD_PREFIX, googleaccount__isnull=False,
        ).exists()
        if google_only:
            return Response({"error": "This account signs in with Google. Use Sign in with Google, then set a "
                                      "password in your profile to sign in with it next time."}, status=401)
        return Response({"error": "invalid username or password"}, status=401)
    token, _ = Token.objects.get_or_create(user=user)
    return Response({"token": token.key, "username": user.username})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def api_logout(request):
    if isinstance(request.auth, Token):
        request.auth.delete()
    return Response(status=204)


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([SignupThrottle])
def google_sign_in_start(request):
    if not settings.GOOGLE_HEALTH_CLIENT_ID or not settings.GOOGLE_HEALTH_CLIENT_SECRET:
        return Response({"error": "Google OAuth credentials are not configured"}, status=503)

    state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(32)
    request.session["google_sign_in"] = {
        "state": state,
        "verifier": verifier,
        "expires": timezone.now().timestamp() + 600,
    }
    request.session.pop("google_sign_in_result", None)
    return Response({
        "authorization_url": build_authorization_url(state, sign_in=True),
        "verifier": verifier,
    })


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def google_sign_in_finish(request):
    result = request.session.get("google_sign_in_result")
    verifier = request.data.get("verifier")
    if (not result or result["expires"] <= timezone.now().timestamp()
            or not isinstance(verifier, str)
            or not secrets.compare_digest(result["verifier"].encode(), verifier.encode())):
        return Response({"error": "Google sign-in expired. Please try again."}, status=400)

    request.session.pop("google_sign_in_result")
    user = get_user_model().objects.filter(pk=result["user_id"], is_active=True).first()
    if user is None:
        return Response({"error": "This account is unavailable."}, status=403)
    token, _ = Token.objects.get_or_create(user=user)
    return Response({"token": token.key})


def _complete_google_sign_in(request, flow, code, state):
    app_url = settings.WEB_APP_URL.rstrip("/")

    def failed(reason, exc=None):
        if exc is not None:
            logger.warning("Google sign-in failed at %s (%s)", reason, type(exc).__name__)
        return redirect(f"{app_url}?google_sign_in={reason}")

    if flow["expires"] <= timezone.now().timestamp():
        return failed("expired")
    if not code:
        return failed("denied")

    try:
        credentials = exchange_authorization_code(code, state, sign_in=True)
    except GoogleScopeDenied as exc:
        return failed("scope_denied", exc)
    except RequestException as exc:
        return failed("oauth_unreachable", exc)
    except Exception as exc:
        return failed("oauth_exchange", exc)

    try:
        claims = google_sign_in_identity(credentials)
    except Exception as exc:
        return failed("google_identity", exc)

    try:
        identity = identity_for_access_token(credentials.token)
    except HTTPError as exc:
        response = exc.response
        response_status = response.status_code if response is not None else None
        reasons = set()
        if response is not None:
            try:
                details = response.json().get("error", {}).get("details", [])
                reasons = {item.get("reason") for item in details if isinstance(item, dict)}
            except (AttributeError, TypeError, ValueError):
                pass
        if "ACCOUNT_NOT_LINKED" in reasons:
            reason = "health_profile"
        elif "SERVICE_DISABLED" in reasons:
            reason = "health_api_disabled"
        else:
            reason = {401: "health_access", 403: "health_access"}.get(
                response_status, "health_unavailable",
            )
        logger.warning("Google Health profile request returned HTTP %s (%s)", response_status, reason)
        return failed(reason)
    except Exception as exc:
        return failed("health_unavailable", exc)
    if not identity.get("healthUserId"):
        return failed("health_unavailable")

    try:
        with transaction.atomic():
            account = GoogleAccount.objects.select_related("user").filter(subject=claims["sub"]).first()
            if account is None:
                owners = list(GoogleHealthConnection.objects.filter(
                    health_user_id=identity["healthUserId"]
                ).select_related("user")[:2])
                if len(owners) > 1:
                    return failed("account_conflict")
                if owners:
                    user = owners[0].user
                    if not user.is_active:
                        return failed("account_disabled")
                    if GoogleAccount.objects.filter(user=user).exists():
                        return failed("account_conflict")
                    account = GoogleAccount.objects.create(subject=claims["sub"], user=user)
                else:
                    user = get_user_model().objects.create_user(
                        username=f"google-{secrets.token_hex(6)}", email=claims.get("email", ""),
                    )
                    account = GoogleAccount.objects.create(subject=claims["sub"], user=user, needs_username=True)
            if not account.user.is_active:
                return failed("account_disabled")
            save_connection(account.user, credentials, identity)
    except Exception as exc:
        return failed("account_save", exc)

    request.session.cycle_key()
    request.session["google_sign_in_result"] = {
        "user_id": account.user_id,
        "verifier": flow["verifier"],
        "expires": timezone.now().timestamp() + 120,
    }
    return redirect(f"{app_url}?google_sign_in=complete")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def google_health_connect(request):
    if not settings.GOOGLE_HEALTH_CLIENT_ID or not settings.GOOGLE_HEALTH_CLIENT_SECRET:
        return Response({"error": "Google Health OAuth credentials are not configured"}, status=503)
    state = secrets.token_urlsafe(32)
    OAuthState.objects.create(
        user=request.user,
        state_hash=hashlib.sha256(state.encode()).hexdigest(),
        expires_at=timezone.now() + timedelta(minutes=10),
    )
    return Response({"authorization_url": build_authorization_url(state, sign_in=True)})


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
@_api_errors
def google_health_callback(request):
    state = request.query_params.get("state")
    code = request.query_params.get("code")
    flow = request.session.get("google_sign_in")
    if flow and state == flow["state"]:
        request.session.pop("google_sign_in")
        return _complete_google_sign_in(request, flow, code, state)

    provider_error = request.query_params.get("error")
    if not state or not (code or provider_error):
        return Response({"error": "code and state are required"}, status=400)
    state_hash = hashlib.sha256(state.encode()).hexdigest()
    with transaction.atomic():
        try:
            oauth_state = OAuthState.objects.select_for_update().select_related("user").get(
                state_hash=state_hash,
                expires_at__gt=timezone.now(),
            )
        except OAuthState.DoesNotExist:
            return Response({"error": "OAuth state is invalid or expired"}, status=400)
        user = oauth_state.user
        oauth_state.delete()

    app_url = settings.WEB_APP_URL.rstrip("/")
    if provider_error:
        return redirect(f"{app_url}?google_health=denied")
    if not user.is_active:
        return redirect(f"{app_url}?google_health=failed")
    try:
        credentials = exchange_authorization_code(code, state, sign_in=True)
        claims = google_sign_in_identity(credentials)
        identity = identity_for_access_token(credentials.token)
        with transaction.atomic():
            account = GoogleAccount.objects.filter(Q(subject=claims["sub"]) | Q(user=user)).first()
            if account and (account.user_id != user.pk or account.subject != claims["sub"]):
                return redirect(f"{app_url}?google_health=account_conflict")
            save_connection(user, credentials, identity)
            if account is None:
                GoogleAccount.objects.create(subject=claims["sub"], user=user)
    except IntegrityError:
        return redirect(f"{app_url}?google_health=account_conflict")
    except GoogleScopeDenied:
        return redirect(f"{app_url}?google_health=scope_denied")
    except HTTPError as exc:
        response = exc.response
        if response is not None:
            try:
                if any(item.get("reason") == "ACCOUNT_NOT_LINKED" for item in response.json().get("error", {}).get("details", [])):
                    return redirect(f"{app_url}?google_health=health_profile")
            except (AttributeError, TypeError, ValueError):
                pass
        logger.warning("Google Health link failed (%s)", type(exc).__name__)
        return redirect(f"{app_url}?google_health=failed")
    except (ValueError, RequestException) as exc:
        logger.warning("Google Health link failed (%s)", type(exc).__name__)
        return redirect(f"{app_url}?google_health=failed")
    return redirect(f"{app_url}?google_health=connected")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def google_health_status(request):
    try:
        connection = request.user.google_health_connection
    except GoogleHealthConnection.DoesNotExist:
        result = {"connected": False}
        if settings.DEBUG and request.user.health_records.filter(source=HealthRecord.MOCK_SOURCE).exists():
            result["mock_data"] = True
        return Response(result)
    return Response({
        "connected": True,
        "health_user_id": connection.health_user_id,
        "legacy_fitbit_user_id": connection.legacy_fitbit_user_id,
        "scopes": connection.granted_scopes,
        "connected_at": connection.created_at,
    })


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@_api_errors
def google_health_sync(request):
    """Sync the given dates from whichever provider the user has connected, despite the URL.

    Without a start, sync everything since the last sync.
    """
    try:
        end_day = date.fromisoformat(request.data.get("end", ""))
        start_day = (
            date.fromisoformat(request.data["start"]) if "start" in request.data
            else catch_up_start(request.user, end_day)
        )
    except (TypeError, ValueError):
        return Response({"error": "start and end must use YYYY-MM-DD format"}, status=400)
    count = sync_daily_health(request.user, start_day, end_day)
    return Response({"synced_records": count, "start": start_day, "end": end_day})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@_api_errors
def competition_sync(request):
    """For installed apps from before December 30, 2026, which still sync here. Only the user's own data is synced.

    Remove once everyone's app has updated.
    """
    end_day = timezone.localdate()
    count = sync_daily_health(request.user, catch_up_start(request.user, end_day), end_day)
    return Response({
        "synced_records": count, "friends_synced": 0, "friends_recent": 0, "friends_failed": 0, "friends_deferred": 0,
    })


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def health_data(request):
    try:
        end_day = date.fromisoformat(request.query_params.get("end", date.today().isoformat()))
        start_day = date.fromisoformat(
            request.query_params.get("start", (end_day - timedelta(days=6)).isoformat())
        )
    except ValueError:
        return Response({"error": "start and end must use YYYY-MM-DD format"}, status=400)
    if start_day > end_day:
        return Response({"error": "start must be on or before end"}, status=400)
    if (end_day - start_day).days > 89:
        return Response({"error": "A query range cannot exceed 90 days"}, status=400)
    records = HealthRecord.objects.filter(
        user=request.user,
        recorded_on__gte=start_day,
        recorded_on__lte=end_day,
    )
    data_type = request.query_params.get("type")
    if data_type:
        records = records.filter(data_type=data_type)
    return Response({"results": [serialize_record(record) for record in records]})


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def friend_requests(request):
    if request.method == "POST":
        username = request.data.get("username", "").strip()
        if not username:
            return Response({"error": "username is required"}, status=400)
        User = get_user_model()
        try:
            recipient = User.objects.get(username=username)
        except User.DoesNotExist:
            return Response({"error": "user not found"}, status=404)
        if recipient.pk == request.user.pk:
            return Response({"error": "you cannot add yourself as a friend"}, status=400)
        existing = Friendship.objects.filter(
            friendship_pair_query(request.user, recipient)
        ).first()
        if existing:
            if existing.status == Friendship.Status.ACCEPTED:
                return Response({"error": "you are already friends"}, status=409)
            if existing.status == Friendship.Status.PENDING:
                return Response({"error": "a friend request already exists"}, status=409)
            existing.requester = request.user
            existing.recipient = recipient
            existing.status = Friendship.Status.PENDING
            existing.save(update_fields=["requester", "recipient", "status", "updated_at"])
            friendship = existing
        else:
            friendship = Friendship.objects.create(requester=request.user, recipient=recipient)
        return Response(
            {"id": friendship.id, "status": friendship.status, "username": recipient.username},
            status=201,
        )

    incoming = Friendship.objects.filter(
        recipient=request.user,
        status=Friendship.Status.PENDING,
    ).select_related("requester")
    outgoing = Friendship.objects.filter(
        requester=request.user,
        status=Friendship.Status.PENDING,
    ).select_related("recipient")
    return Response({
        "incoming": [
            {"id": item.id, "username": item.requester.username, "created_at": item.created_at}
            for item in incoming
        ],
        "outgoing": [
            {"id": item.id, "username": item.recipient.username, "created_at": item.created_at}
            for item in outgoing
        ],
    })


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def respond_to_friend_request(request, request_id):
    action = request.data.get("action")
    if action not in ("accept", "decline"):
        return Response({"error": "action must be accept or decline"}, status=400)
    try:
        friendship = Friendship.objects.get(
            id=request_id,
            recipient=request.user,
            status=Friendship.Status.PENDING,
        )
    except Friendship.DoesNotExist:
        return Response({"error": "pending friend request not found"}, status=404)
    friendship.status = (
        Friendship.Status.ACCEPTED if action == "accept" else Friendship.Status.DECLINED
    )
    friendship.save(update_fields=["status", "updated_at"])
    return Response({"id": friendship.id, "status": friendship.status})


@api_view(["GET", "DELETE"])
@permission_classes([IsAuthenticated])
def friends(request):
    accepted = Friendship.objects.filter(status=Friendship.Status.ACCEPTED).filter(
        Q(requester=request.user) | Q(recipient=request.user)
    ).select_related("requester", "recipient")
    if request.method == "DELETE":
        username = request.query_params.get("username", "")
        User = get_user_model()
        try:
            friend = User.objects.get(username=username)
        except User.DoesNotExist:
            return Response({"error": "friend not found"}, status=404)
        deleted, _ = Friendship.objects.filter(
            friendship_pair_query(request.user, friend), status=Friendship.Status.ACCEPTED
        ).delete()
        if not deleted:
            return Response({"error": "accepted friendship not found"}, status=404)
        return Response(status=204)

    return Response({"friends": [
        {
            "username": (
                item.recipient.username if item.requester_id == request.user.id else item.requester.username
            )
        }
        for item in accepted
    ]})
