import logging
from datetime import timedelta
from time import sleep

from django.core.management.base import BaseCommand
from django.db import close_old_connections
from django.utils import timezone

from health.models import GoogleHealthConnection, Workout, WorkoutPushSubscription
from health.services import authorized_credentials, sync_exercise_sessions
from health.workout_autoend import end_forgotten_workout

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Find new synced workouts for users with workout notifications, and end workouts people forgot to end."

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true", help="Run one detection pass.")
        parser.add_argument("--interval", type=int, default=300)

    def handle(self, *args, **options):
        while True:
            close_old_connections()
            today = timezone.localdate()
            subscribed = set(WorkoutPushSubscription.objects.values_list("user_id", flat=True))
            working_out = set(Workout.objects.filter(ended_at__isnull=True).values_list("user_id", flat=True))
            connections = GoogleHealthConnection.objects.filter(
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
            if options["once"]:
                break
            sleep(max(60, options["interval"]))
