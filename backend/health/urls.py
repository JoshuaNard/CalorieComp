from django.urls import path
from .competition import competition
from .checkins import checkins, checkin_detail, checkin_photo, workout_notifications
from .profile import current_user, set_password
from .workout_log import end_workout, pause_workout, resume_workout, workout_detail, workout_stats, workouts
from .social import friend_activity, friend_overview
from .dashboard import dashboard_preferences, sync_metric
from .oura import oura_callback, oura_connect, oura_connection

from .views import (
    api_login,
    api_logout,
    google_health_callback,
    google_health_connect,
    google_health_status,
    competition_sync,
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
    path("auth/password/", set_password, name="set-password"),
    path("providers/google-health/connect/", google_health_connect, name="google-health-connect"),
    path("providers/google-health/callback/", google_health_callback, name="google-health-callback"),
    path("providers/google-health/status/", google_health_status, name="google-health-status"),
    path("providers/google-health/sync/", google_health_sync, name="google-health-sync"),
    path("providers/oura/", oura_connection, name="oura-connection"),
    path("providers/oura/connect/", oura_connect, name="oura-connect"),
    path("providers/oura/callback/", oura_callback, name="oura-callback"),
    path("health-data/", health_data, name="health-data"),
    path("health-dashboard/", dashboard_preferences),
    path("health-dashboard/sync/", sync_metric),
    path("friends/", friends, name="friends"),
    path("friends/activity/", friend_activity, name="friend-activity"),
    path("friends/activity/<str:username>/", friend_overview, name="friend-overview"),
    path("competition/", competition, name="competition"),
    path("competition/sync/", competition_sync, name="competition-sync"),
    path("check-ins/", checkins, name="check-ins"),
    path("check-ins/<int:checkin_id>/", checkin_detail, name="check-in-detail"),
    path("check-ins/<int:checkin_id>/photo/<str:side>/", checkin_photo, name="check-in-photo"),
    path("workouts/", workouts, name="workouts"),
    path("workouts/<int:workout_id>/", workout_detail, name="workout-detail"),
    path("workouts/<int:workout_id>/stats/", workout_stats, name="workout-stats"),
    path("workouts/<int:workout_id>/pause/", pause_workout, name="workout-pause"),
    path("workouts/<int:workout_id>/end/", end_workout, name="workout-end"),
    path("workouts/<int:workout_id>/resume/", resume_workout, name="workout-resume"),
    path("workout-notifications/", workout_notifications, name="workout-notifications"),
    path("friends/requests/", friend_requests, name="friend-requests"),
    path("friends/requests/<int:request_id>/respond/", respond_to_friend_request, name="respond-friend-request"),
]
