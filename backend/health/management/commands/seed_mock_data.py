from datetime import UTC, datetime, time, timedelta
from random import Random

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from health.models import Friendship, HealthRecord

DEMO_PASSWORD = "caloriecomp-local-demo"
PROFILES = {
    "demo-josh": 9200,
    "demo-josh1": 6500,
    "demo-josh2": 4400,
}


def daily_values(username, day, typical_steps):
    rng = Random(f"{username}:{day.isoformat()}")
    steps = typical_steps + rng.randint(-2200, 2800)
    minutes_asleep = rng.randint(345, 495)
    wake_time = datetime.combine(day, time(rng.randint(6, 8), rng.randint(0, 59)), tzinfo=UTC)
    bed_time = wake_time - timedelta(minutes=minutes_asleep + rng.randint(10, 35))

    return {
        "steps": {"countSum": str(steps)},
        "distance": {"millimetersSum": str(round(steps * rng.uniform(640, 810)))},
        "active-energy-burned": {"kcalSum": round(steps * rng.uniform(0.045, 0.075), 1)},
        "sleep": {"sessions": [{
            "interval": {
                "startTime": bed_time.isoformat().replace("+00:00", "Z"),
                "endTime": wake_time.isoformat().replace("+00:00", "Z"),
            },
            "summary": {"minutesAsleep": str(minutes_asleep)},
        }]},
    }


class Command(BaseCommand):
    help = "Seed three local demo accounts and seven days of synthetic health data."

    @transaction.atomic
    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Mock data can only be seeded with DEBUG enabled.")

        User = get_user_model()
        today = timezone.now().date()
        users = {}
        for username, typical_steps in PROFILES.items():
            email = f"{username}@example.invalid"
            user, created = User.objects.get_or_create(username=username, defaults={"email": email})
            if not created and (
                user.email != email
                or hasattr(user, "googleaccount")
                or hasattr(user, "google_health_connection")
            ):
                raise CommandError(f"{username} is already in use by a non-demo account.")

            if created:
                user.set_password(DEMO_PASSWORD)
                user.save(update_fields=["password"])
            users[username] = user

            for offset in range(7):
                day = today - timedelta(days=offset)
                for data_type, value in daily_values(username, day, typical_steps).items():
                    HealthRecord.objects.get_or_create(
                        user=user,
                        data_type=data_type,
                        recorded_on=day,
                        defaults={"value": value, "source": HealthRecord.MOCK_SOURCE},
                    )

        self.seed_friendship(users["demo-josh"], users["demo-josh1"], Friendship.Status.ACCEPTED)
        self.seed_friendship(users["demo-josh2"], users["demo-josh"], Friendship.Status.PENDING)

        self.stdout.write(self.style.SUCCESS(
            "Seeded seven days of mock data for demo-josh, demo-josh1, and demo-josh2."
        ))

    def seed_friendship(self, requester, recipient, status):
        if not Friendship.objects.filter(requester=recipient, recipient=requester).exists():
            Friendship.objects.get_or_create(
                requester=requester,
                recipient=recipient,
                defaults={"status": status},
            )
