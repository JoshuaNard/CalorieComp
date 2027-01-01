import logging
from datetime import timedelta
from time import sleep

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import close_old_connections
from django.db.models import Q
from django.utils import timezone

from health.models import GoogleHealthConnection, Workout, WorkoutPushSubscription
from health.services import authorized_credentials, catch_up_start, sync_daily_health, sync_exercise_sessions
from health.workout_autoend import end_forgotten_workout

logger = logging.getLogger(__name__)


def sync_everyone():
    """Sync every linked account, so friends see current data even if its owner hasn't opened the app.

    Runs after workout detection so a long or failed sync doesn't hold up notifications.
    """
    uses_google = Q(google_health_connection__isnull=False, oura_connection__isnull=True)
    # Oura accounts waiting to be reconnected can't sync until their owner does that.
    uses_oura = Q(oura_connection__needs_reconnect=False)
    today = timezone.localdate()
    for user in get_user_model().objects.filter(uses_google | uses_oura, is_active=True).order_by("pk"):
        try:
            sync_daily_health(user, catch_up_start(user, today), today)
        except Exception as exc:
            logger.warning("Background sync failed for a linked account (%s)", type(exc).__name__)


class Command(BaseCommand):
    help = "Sync everyone's health data, find new workouts to notify about, and end workouts people forgot to end."

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true", help="Run one detection pass.")
        parser.add_argument("--interval", type=int, default=300)

    def handle(self, *args, **options):
        while True:
            close_old_connections()
            today = timezone.localdate()
            subscribed = set(WorkoutPushSubscription.objects.values_list("user_id", flat=True))
            working_out = set(Workout.objects.filter(ended_at__isnull=True).values_list("user_id", flat=True))
            connections = GoogleHealthConnection.objects.in_use().filter(
                user_id__in=subscribed | working_out, user__is_active=True,
            ).select_related("user")
            for connection in connections.iterator():
                try:
                    credentials = authorized_credentials(connection)
                    if connection.user_id in working_out:
                        end_forgotten_workout(connection.user, credentials.token)
                    if connection.user_id in subscribed:
                        sync_exercise_sessions(connection.user, credentials.token, today - timedelta(days=1), today, record_empty_days=False)
                except Exception as exc:
                    logger.warning("Workout detection failed for a linked account (%s)", type(exc).__name__)
            sync_everyone()
            if options["once"]:
                break
            sleep(max(60, options["interval"]))
