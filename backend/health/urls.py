from django.urls import path

from .views import (
    api_login,
    api_logout,
    current_user,
    google_health_callback,
    google_health_connect,
    google_health_status,
    google_health_sync,
    google_sign_in_finish,
    google_sign_in_start,
    health_check,
    health_data,
    friend_requests,
    friends,
    register,
    respond_to_friend_request,
)

urlpatterns = [path("health/", health_check, name="health-check")]
urlpatterns += [
    path("auth/register/", register, name="register"),
    path("auth/login/", api_login, name="api-login"),
    path("auth/logout/", api_logout, name="api-logout"),
    path("auth/google/start/", google_sign_in_start, name="google-sign-in-start"),
    path("auth/google/finish/", google_sign_in_finish, name="google-sign-in-finish"),
    path("auth/me/", current_user, name="current-user"),
    path("providers/google-health/connect/", google_health_connect, name="google-health-connect"),
    path("providers/google-health/callback/", google_health_callback, name="google-health-callback"),
    path("providers/google-health/status/", google_health_status, name="google-health-status"),
    path("providers/google-health/sync/", google_health_sync, name="google-health-sync"),
    path("health-data/", health_data, name="health-data"),
    path("friends/", friends, name="friends"),
    path("friends/requests/", friend_requests, name="friend-requests"),
    path("friends/requests/<int:request_id>/respond/", respond_to_friend_request, name="respond-friend-request"),
]
