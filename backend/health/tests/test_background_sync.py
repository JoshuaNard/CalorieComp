from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone

from ..models import GoogleHealthConnection


@patch("health.management.commands.watch_workouts.sync_daily_health")
class BackgroundSyncTests(TestCase):
    def link(self, username, **fields):
        user = get_user_model().objects.create_user(username=username, **fields)
        GoogleHealthConnection.objects.create(
            user=user, health_user_id=username, access_token_encrypted="unused",
            synced_through=timezone.localdate() - timedelta(days=3),
        )
        return user

    def test_syncs_people_without_notifications_since_their_last_sync(self, sync):
        user = self.link("alex")
        self.link("inactive", is_active=False)
        get_user_model().objects.create_user(username="unlinked")
        call_command("watch_workouts", "--once")
        today = timezone.localdate()
        sync.assert_called_once_with(user, today - timedelta(days=3), today)

    def test_one_failed_account_does_not_stop_the_others(self, sync):
        users = [self.link("alex"), self.link("blair")]
        sync.side_effect = [RuntimeError("Google is down"), 4]
        with self.assertLogs("health.management.commands.watch_workouts", "WARNING"):
            call_command("watch_workouts", "--once")
        self.assertEqual([call.args[0] for call in sync.call_args_list], users)
