from datetime import UTC, datetime, time, timedelta
from random import Random

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import models, transaction
from django.utils import timezone

from health.models import CompetitionPreferences, Friendship, HealthRecord

DEMO_HISTORY_DAYS = 90
DEMO_PASSWORD = "caloriecomp-local-demo"
PROFILES = {
    "demo-josh": 9200,
    "demo-josh1": 6500,
    "demo-josh2": 4400,
}


def daily_values(username, day, typical_steps, *, today):
    rng = Random(f"{username}:{day.isoformat()}")
    steps = typical_steps + rng.randint(-2200, 2800)
    minutes_asleep = rng.randint(345, 495)
    minutes_awake = rng.randint(12, 35)
    wake_time = datetime.combine(day, time(rng.randint(6, 8), rng.randint(0, 59)), tzinfo=UTC)
    bed_time = wake_time - timedelta(minutes=minutes_asleep + minutes_awake)

    if day == today:
        steps = round(steps * rng.uniform(0.22, 0.52))
    active = round(steps * rng.uniform(0.045, 0.075), 1)
    basal = rng.randint(1100, 1600) if day != today else rng.randint(100, 260)
    unattributed = rng.randint(15, 65)

    # Allocate more deep sleep early and longer REM periods toward morning.
    pattern = [
        ("LIGHT", 15), ("DEEP", 12), ("LIGHT", 8), ("REM", 5),
        ("AWAKE", 0), ("LIGHT", 11), ("DEEP", 8), ("LIGHT", 7), ("REM", 9),
        ("AWAKE", 0), ("LIGHT", 11), ("REM", 14),
    ]
    weights = [weight + rng.randint(-2, 2) if weight else 0 for _, weight in pattern]
    remaining_weight = sum(weights)
    asleep_left = minutes_asleep
    first_awake = rng.randint(4, minutes_awake - 4)
    awake_periods = iter((first_awake, minutes_awake - first_awake))
    baseline = rng.randint(50, 61)
    heart_rate_offsets = {"LIGHT": 3, "DEEP": -3, "REM": 7, "AWAKE": 12}
    stages = []
    stage_start = bed_time
    for (stage, _), weight in zip(pattern, weights, strict=True):
        if stage == "AWAKE":
            minutes = next(awake_periods)
        else:
            minutes = round(asleep_left * weight / remaining_weight)
            asleep_left -= minutes
            remaining_weight -= weight
        stage_end = stage_start + timedelta(minutes=minutes)
        stages.append({
            "type": stage,
            "startTime": stage_start.isoformat(),
            "endTime": stage_end.isoformat(),
            "startUtcOffset": "0s",
            "endUtcOffset": "0s",
            "averageHeartRate": baseline + heart_rate_offsets[stage] + rng.randint(-2, 2),
            "heartRateSampleCount": rng.randint(minutes, minutes * 3),
        })
        stage_start = stage_end

    workout_rng = Random(f"workout:{username}:{day.isoformat()}")
    workout_minutes = max(0, round(steps / 260) + workout_rng.randint(-13, 13))
    workout_start = datetime.combine(day, time(7, 0), tzinfo=UTC)
    workouts = [{
        "exerciseType": workout_rng.choice(["RUNNING", "WALKING", "BIKING", "AEROBIC_WORKOUT"]) if typical_steps > 8000
        else workout_rng.choice(["WALKING", "BIKING", "AEROBIC_WORKOUT"]),
        "activeDuration": f"{workout_minutes * 60}s",
        "metricsSummary": {
            "caloriesKcal": round(active * min(1, workout_minutes / 80), 1),
            "distanceMillimeters": round(steps * 700 * min(1, workout_minutes / 90)),
        },
        "interval": {
            "startTime": workout_start.isoformat(),
            "endTime": (workout_start + timedelta(minutes=workout_minutes)).isoformat(),
        },
    }] if workout_minutes >= 12 else []

    return {
        "exercise": {"sessions": workouts},
        "steps": {"countSum": str(steps)},
        "distance": {"millimetersSum": str(round(steps * rng.uniform(640, 810)))},
        "active-energy-burned": {"kcalSum": active},
        "total-calories": {"kcalSum": round(active + basal + unattributed, 1), "basalKcal": basal},
        "sleep": {"sessions": [{
            "type": "STAGES",
            "interval": {
                "startTime": bed_time.isoformat(),
                "endTime": wake_time.isoformat(),
                "startUtcOffset": "0s",
                "endUtcOffset": "0s",
            },
            "metadata": {"mainSleep": True, "nap": False, "processed": True},
            "summary": {
                "minutesAsleep": str(minutes_asleep),
                "minutesAwake": str(minutes_awake),
                "minutesInSleepPeriod": str(minutes_asleep + minutes_awake),
            },
            "stages": stages,
        }]},
    }


class Command(BaseCommand):
    help = "Seed three local demo accounts and 90 days of synthetic health data."

    @transaction.atomic
    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Mock data can only be seeded with DEBUG enabled.")

        User = get_user_model()
        today = timezone.localdate()
        users = {}
        for username, typical_steps in PROFILES.items():
            email = f"{username}@example.invalid"
            user, created = User.objects.get_or_create(username=username, defaults={"email": email})
            if not created and (
                user.email != email
                or hasattr(user, "googleaccount")
                or hasattr(user, "google_health_connection")
                or hasattr(user, "oura_connection")
            ):
                raise CommandError(f"{username} is already in use by a non-demo account.")

            if created:
                user.set_password(DEMO_PASSWORD)
                user.save(update_fields=["password"])
            users[username] = user

            for offset in range(DEMO_HISTORY_DAYS):
                day = today - timedelta(days=offset)
                for data_type, value in daily_values(username, day, typical_steps, today=today).items():
                    record, created = HealthRecord.objects.get_or_create(
                        user=user,
                        data_type=data_type,
                        recorded_on=day,
                        defaults={"value": value, "source": HealthRecord.MOCK_SOURCE},
                    )
                    if not created and record.source == HealthRecord.MOCK_SOURCE and record.value != value:
                        record.value = value
                        record.save(update_fields=["value"])

        self.seed_friendship(users["demo-josh"], users["demo-josh1"], Friendship.Status.ACCEPTED)
        self.seed_friendship(users["demo-josh2"], users["demo-josh"], Friendship.Status.PENDING)

        for username, user in users.items():
            nearby = [friend for name, friend in users.items()
                      if name != username and Friendship.objects.filter(
                          status=Friendship.Status.ACCEPTED
                      ).filter(
                          models.Q(requester=user, recipient=friend) |
                          models.Q(requester=friend, recipient=user)
                      ).exists()]
            preferences, created = CompetitionPreferences.objects.get_or_create(
                user=user, defaults={"share_progress": True, "share_extended_progress": True, "share_activity": True}
            )
            if created:
                preferences.friends.set(nearby)

        self.stdout.write(self.style.SUCCESS(
            "Seeded 90 days of mock data for demo-josh, demo-josh1, and demo-josh2."
        ))

    def seed_friendship(self, requester, recipient, status):
        if not Friendship.objects.filter(requester=recipient, recipient=requester).exists():
            Friendship.objects.get_or_create(
                requester=requester,
                recipient=recipient,
                defaults={"status": status},
            )
