from django.conf import settings
from django.db import models


class TimestampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class GoogleHealthConnection(TimestampedModel):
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


class GoogleAccount(models.Model):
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
