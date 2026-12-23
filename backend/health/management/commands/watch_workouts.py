import logging
from datetime import timedelta
from time import sleep

from django.core.management.base import BaseCommand
from django.db import close_old_connections
from django.utils import timezone

from health.models import GoogleHealthConnection, WorkoutPushSubscription
from health.services import authorized_credentials, sync_exercise_sessions

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Check for new synced workouts for users who enabled workout notifications."

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true", help="Run one detection pass.")
        parser.add_argument("--interval", type=int, default=300)

    def handle(self, *args, **options):
        while True:
            close_old_connections()
            today = timezone.localdate()
            connections = GoogleHealthConnection.objects.filter(
                user_id__in=WorkoutPushSubscription.objects.values("user_id"), user__is_active=True,
            ).select_related("user")
            for connection in connections.iterator():
                try:
                    credentials = authorized_credentials(connection)
                    sync_exercise_sessions(connection.user, credentials.token, today - timedelta(days=1), today, record_empty_days=False)
                except Exception as exc:
                    logger.warning("Workout detection failed for a linked account (%s)", type(exc).__name__)
            if options["once"]:
                break
            sleep(max(60, options["interval"]))
