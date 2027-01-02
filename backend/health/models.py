from django.conf import settings
from django.db import models


class TimestampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class GoogleHealthConnectionQuerySet(models.QuerySet):
    def in_use(self):
        """Connections to sync from. Someone who connects Oura gets their data from it instead, so the two never mix."""
        return self.filter(user__oura_connection__isnull=True)


class GoogleHealthConnection(TimestampedModel):
    objects = GoogleHealthConnectionQuerySet.as_manager()

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="google_health_connection",
    )
    health_user_id = models.CharField(max_length=128)
    legacy_fitbit_user_id = models.CharField(max_length=64, blank=True)
    access_token_encrypted = models.TextField()
    refresh_token_encrypted = models.TextField(blank=True)
    token_expiry = models.DateTimeField(null=True, blank=True)
    granted_scopes = models.JSONField(default=list)
    # Every day up to this one has been synced; the day itself may have been synced partway through.
    synced_through = models.DateField(null=True, blank=True)


class OuraConnection(TimestampedModel):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="oura_connection")
    access_token_encrypted = models.TextField()
    refresh_token_encrypted = models.TextField()
    token_expiry = models.DateTimeField()
    # Oura rejected the stored refresh token, so only linking again can restore access.
    needs_reconnect = models.BooleanField(default=False)
    # As for Google Health: every day up to this one has been synced.
    synced_through = models.DateField(null=True, blank=True)


class GoogleAccount(models.Model):
    needs_username = models.BooleanField(default=False)
    subject = models.CharField(max_length=255, unique=True)
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)


class HealthRecord(TimestampedModel):
    MOCK_SOURCE = "mock"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="health_records",
    )
    data_type = models.CharField(max_length=80)
    recorded_on = models.DateField()
    value = models.JSONField()
    source = models.CharField(max_length=40, default="google_health")

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("user", "data_type", "recorded_on"),
                name="unique_health_record_per_user_type_day",
            ),
        ]
        ordering = ("-recorded_on", "data_type")


class OAuthState(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    state_hash = models.CharField(max_length=64, unique=True)
    expires_at = models.DateTimeField(db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)


class Friendship(TimestampedModel):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        ACCEPTED = "accepted", "Accepted"
        DECLINED = "declined", "Declined"

    requester = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="friend_requests_sent",
    )
    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="friend_requests_received",
    )
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("requester", "recipient"),
                name="unique_friendship_direction",
            ),
            models.CheckConstraint(
                condition=~models.Q(requester=models.F("recipient")),
                name="friendship_cannot_target_self",
            ),
        ]


class CompetitionPreferences(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    friends = models.ManyToManyField(settings.AUTH_USER_MODEL, related_name="competition_viewers", blank=True)
    share_progress = models.BooleanField(default=False)
    step_goal = models.PositiveIntegerField(default=70000)
    calorie_goal = models.PositiveIntegerField(default=3500)
    workout_goal = models.PositiveIntegerField(default=150)
    sleep_goal = models.PositiveIntegerField(default=49)
    distance_goal = models.PositiveIntegerField(default=35)
    share_extended_progress = models.BooleanField(default=False)
    share_activity = models.BooleanField(default=False)
    view = models.JSONField(default=dict, blank=True)


class UserProfile(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    birth_date = models.DateField(null=True, blank=True)
    height_cm = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    weight_kg = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)

    class Theme(models.TextChoices):
        SYSTEM = "system", "Match device"
        LIGHT = "light", "Light"
        DARK = "dark", "Dark"

    theme = models.CharField(max_length=8, choices=Theme.choices, default=Theme.SYSTEM)


class Workout(TimestampedModel):
    """A workout the user began in the app. It is in progress until ended_at is set."""

    class EndedBy(models.TextChoices):
        USER = "user", "User"
        HEART_RATE = "heart_rate", "Heart rate"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="workouts")
    exercise_type = models.CharField(max_length=80, default="WORKOUT")
    started_at = models.DateTimeField()
    ended_at = models.DateTimeField(null=True, blank=True)
    ended_by = models.CharField(max_length=12, choices=EndedBy.choices, blank=True, default="")
    # Heart rate from before this can't end the workout, or resuming would just end it again.
    resumed_at = models.DateTimeField(null=True, blank=True)
    # Set while paused. Finished pauses add up in paused_seconds and don't count toward the length.
    paused_at = models.DateTimeField(null=True, blank=True)
    paused_seconds = models.FloatField(default=0)
    # The latest calories, steps, distance and heart rate from the watch; see workout_stats.
    stats = models.JSONField(null=True, blank=True)

    @property
    def minutes(self):
        """Length of a finished workout without its pauses."""
        return max(0, (self.ended_at - self.started_at).total_seconds() - self.paused_seconds) / 60

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("user",), condition=models.Q(ended_at__isnull=True), name="one_workout_in_progress_per_user",
            ),
            models.CheckConstraint(
                condition=models.Q(ended_at__isnull=True) | models.Q(ended_at__gt=models.F("started_at")),
                name="workout_ends_after_it_starts",
            ),
        ]
        ordering = ("-started_at", "-pk")


class WorkoutCheckIn(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    started_at = models.DateTimeField()
    # The workout timed in the app, if the check-in is for one.
    workout = models.OneToOneField(Workout, on_delete=models.SET_NULL, null=True, blank=True, related_name="checkin")
    provider_key = models.CharField(max_length=64, null=True, blank=True)
    exercise_type = models.CharField(max_length=80, default="WORKOUT")
    share_results = models.BooleanField(default=False)
    caption = models.CharField(max_length=280, blank=True, default="")
    manual_minutes = models.FloatField(null=True, blank=True)
    manual_calories = models.FloatField(null=True, blank=True)
    manual_distance = models.FloatField(null=True, blank=True)
    front_photo = models.BinaryField(null=True, blank=True)
    rear_photo = models.BinaryField(null=True, blank=True)
    posted_at = models.DateTimeField(null=True, blank=True)
    # When the workout photo was taken, as reported by the camera device.
    captured_at = models.DateTimeField(null=True, blank=True)
    dismissed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("user", "provider_key"), name="unique_checkin_provider_workout"),
        ]
        ordering = ("-started_at", "-pk")


class WorkoutPushSubscription(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    endpoint = models.CharField(max_length=2048, unique=True)
    p256dh = models.CharField(max_length=128)
    auth = models.CharField(max_length=64)


class DashboardPreferences(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    widgets = models.JSONField(default=list)
    sections = models.JSONField(default=list)
