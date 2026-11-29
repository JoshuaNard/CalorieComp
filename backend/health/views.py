from datetime import date, timedelta
from functools import wraps
import hashlib
import secrets

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model, login
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.authentication import TokenAuthentication

from .models import GoogleHealthConnection, HealthRecord, OAuthState
from .services import (
    build_authorization_url,
    exchange_authorization_code,
    identity_for_access_token,
    save_connection,
    serialize_record,
    sync_daily_health,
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
                {"error": "The Google Health request failed. Check configuration and try again."},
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
def register(request):
    username = request.data.get("username", "").strip()
    password = request.data.get("password", "")
    email = request.data.get("email", "").strip()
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
def api_login(request):
    username = request.data.get("username", "").strip()
    password = request.data.get("password", "")
    user = authenticate(request, username=username, password=password)
    if user is None:
        return Response({"error": "invalid username or password"}, status=401)
    token, _ = Token.objects.get_or_create(user=user)
    return Response({"token": token.key, "username": user.username})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def api_logout(request):
    if isinstance(request.auth, Token):
        request.auth.delete()
    return Response(status=204)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def current_user(request):
    return Response({"username": request.user.username, "email": request.user.email})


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
    return Response({"authorization_url": build_authorization_url(state)})


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
@_api_errors
def google_health_callback(request):
    provider_error = request.query_params.get("error")
    if provider_error:
        return Response({"error": "Google authorization was not completed"}, status=400)
    code = request.query_params.get("code")
    state = request.query_params.get("state")
    if not code or not state:
        return Response({"error": "code and state are required"}, status=400)
    state_hash = hashlib.sha256(state.encode()).hexdigest()
    try:
        oauth_state = OAuthState.objects.select_related("user").get(
            state_hash=state_hash,
            expires_at__gt=timezone.now(),
        )
    except OAuthState.DoesNotExist:
        return Response({"error": "OAuth state is invalid or expired"}, status=400)
    oauth_state.delete()
    credentials = exchange_authorization_code(code, state)
    identity = identity_for_access_token(credentials.token)
    connection = save_connection(oauth_state.user, credentials, identity)
    return Response({
        "status": "connected",
        "health_user_id": connection.health_user_id,
        "legacy_fitbit_user_id": connection.legacy_fitbit_user_id,
    })


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def google_health_status(request):
    try:
        connection = request.user.google_health_connection
    except GoogleHealthConnection.DoesNotExist:
        return Response({"connected": False})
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
    try:
        start_day = date.fromisoformat(request.data.get("start", ""))
        end_day = date.fromisoformat(request.data.get("end", ""))
    except (TypeError, ValueError):
        return Response({"error": "start and end must use YYYY-MM-DD format"}, status=400)
    count = sync_daily_health(request.user, start_day, end_day)
    return Response({"synced_records": count, "start": start_day, "end": end_day})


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
