import json
from hashlib import sha256
from datetime import timedelta
from io import BytesIO
from unittest.mock import patch

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from ..checkins import prompt_for_synced_workout
from ..models import CompetitionPreferences, Friendship, GoogleHealthConnection, HealthRecord, WorkoutCheckIn, WorkoutPushSubscription
from ..workout_push import encoded, notify_checkin


def photo(name):
    contents = BytesIO()
    Image.new("RGB", (64, 64), "#4682b4").save(contents, "JPEG")
    return SimpleUploadedFile(name, contents.getvalue(), content_type="image/jpeg")


class CheckInTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(username="alex")
        self.friend = User.objects.create_user(username="maya")
        self.stranger = User.objects.create_user(username="sam")
        for user in (self.user, self.friend, self.stranger):
            GoogleHealthConnection.objects.create(user=user, health_user_id=user.username, access_token_encrypted="unused")
        Friendship.objects.create(requester=self.user, recipient=self.friend, status=Friendship.Status.ACCEPTED)
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    @patch("health.checkins.notify_checkin")
    def test_start_post_and_remove_checkin_with_friend_only_photo_access(self, notify):
        with self.captureOnCommitCallbacks(execute=True):
            started = self.client.post(reverse("check-ins"))
            repeated = self.client.post(reverse("check-ins"))
        self.assertEqual(started.status_code, 201)
        checkin_id = started.json()["id"]
        self.assertEqual(repeated.json()["id"], checkin_id)
        notify.assert_called_once_with(self.user.pk, checkin_id)
        detail = reverse("check-in-detail", args=[checkin_id])
        self.assertEqual(self.client.post(detail, {"front": photo("front.jpg")}, format="multipart").status_code, 400)
        response = self.client.post(detail, {"front": photo("front.jpg"), "rear": photo("rear.jpg")}, format="multipart")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["posted_at"])
        self.assertEqual(self.client.get(reverse("check-ins")).json()["pending"], [])
        image_url = reverse("check-in-photo", args=[checkin_id, "front"])

        self.client.force_authenticate(self.stranger)
        self.assertEqual(self.client.get(image_url).status_code, 404)
        self.client.force_authenticate(self.friend)
        image = self.client.get(image_url)
        self.assertEqual(image.status_code, 200)
        self.assertEqual(image["Content-Type"], "image/jpeg")
        self.assertEqual(self.client.get(reverse("friend-activity")).json()["check_ins"][0]["id"], checkin_id)
        self.assertEqual(self.client.delete(detail).status_code, 404)

        self.client.force_authenticate(self.user)
        self.assertEqual(self.client.delete(detail).status_code, 204)
        self.client.force_authenticate(self.friend)
        self.assertEqual(self.client.get(image_url).status_code, 404)
        self.assertEqual(self.client.get(reverse("friend-activity")).json()["check_ins"], [])

    @patch("health.checkins.notify_checkin")
    def test_recent_synced_workout_generates_only_one_prompt(self, notify):
        workout = {"exerciseType": "RUNNING", "interval": {"startTime": (timezone.now() - timedelta(minutes=30)).isoformat()}}
        with self.captureOnCommitCallbacks(execute=True):
            prompt_for_synced_workout(self.user, workout)
            prompt_for_synced_workout(self.user, workout)
            prompt_for_synced_workout(self.user, {"interval": {"startTime": (timezone.now() - timedelta(days=1)).isoformat()}})
        self.assertEqual(WorkoutCheckIn.objects.filter(user=self.user).count(), 1)
        notify.assert_called_once()
        self.assertEqual(self.client.get(reverse("check-ins")).json()["pending"][0]["type"], "RUNNING")

    @patch("health.checkins.notify_checkin")
    def test_posted_checkin_gains_workout_results_even_when_provider_sync_is_late(self, notify):
        started = timezone.now() - timedelta(hours=3)
        checkin = WorkoutCheckIn.objects.create(user=self.user, started_at=started)
        response = self.client.post(reverse("check-in-detail", args=[checkin.pk]), {
            "front": photo("front.jpg"), "rear": photo("rear.jpg"), "exercise_type": "RUNNING",
        }, format="multipart")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["type"], "RUNNING")
        session = {
            "exerciseType": "RUNNING",
            "interval": {"startTime": started.isoformat()},
            "activeDuration": "1800s",
            "metricsSummary": {"caloriesKcal": 240, "distanceMillimeters": 5000000},
        }
        HealthRecord.objects.create(user=self.user, recorded_on=timezone.localdate(started), data_type="exercise",
                                    value={"sessions": [session]})
        with self.captureOnCommitCallbacks(execute=True):
            prompt_for_synced_workout(self.user, session)
        notify.assert_not_called()
        checkin.refresh_from_db()
        self.assertTrue(checkin.provider_key)
        self.client.force_authenticate(self.friend)
        data = self.client.get(reverse("friend-activity")).json()
        self.assertEqual(data["check_ins"][0]["results"], {"minutes": 30, "calories": 240, "distance": 5})
        self.assertEqual(data["workouts"], [])
        CompetitionPreferences.objects.update_or_create(user=self.user, defaults={"share_activity": True})
        data = self.client.get(reverse("friend-activity")).json()
        self.assertEqual(data["workouts"], [])
        self.assertEqual(len(data["check_ins"]), 1)

        # Earlier photo-only posts do not grant new result-sharing permission.
        WorkoutCheckIn.objects.filter(pk=checkin.pk).update(share_results=False)
        CompetitionPreferences.objects.filter(user=self.user).update(share_activity=False)
        data = self.client.get(reverse("friend-activity")).json()
        self.assertIsNone(data["check_ins"][0]["results"])
        self.assertFalse(data["check_ins"][0]["results_shared"])

    @patch("health.checkins.notify_checkin")
    def test_upload_carries_entered_workout_details_and_caption(self, notify):
        checkin = WorkoutCheckIn.objects.create(user=self.user, started_at=timezone.now())
        detail = reverse("check-in-detail", args=[checkin.pk])
        invalid = self.client.post(detail, {"front": photo("f.jpg"), "rear": photo("r.jpg"), "minutes": "9999"}, format="multipart")
        self.assertEqual(invalid.status_code, 400)
        response = self.client.post(detail, {
            "front": photo("f.jpg"), "rear": photo("r.jpg"), "exercise_type": "STRENGTH_TRAINING",
            "minutes": "45", "calories": "320", "distance": "", "caption": "  Leg day  ",
        }, format="multipart")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["results"], {"minutes": 45, "calories": 320, "distance": None})
        self.assertEqual(response.json()["results_source"], "manual")
        self.client.force_authenticate(self.friend)
        post = self.client.get(reverse("friend-activity")).json()["check_ins"][0]
        self.assertEqual(post["caption"], "Leg day")
        self.assertEqual(post["type"], "STRENGTH_TRAINING")
        self.assertEqual(post["results"]["calories"], 320)

    @patch("health.checkins.notify_checkin")
    def test_photo_time_is_shared_and_implausible_times_fall_back(self, notify):
        detail = lambda checkin: reverse("check-in-detail", args=[checkin.pk])
        taken = timezone.now() - timedelta(minutes=40)
        first = WorkoutCheckIn.objects.create(user=self.user, started_at=taken)
        self.client.post(detail(first), {"front": photo("f.jpg"), "rear": photo("r.jpg"),
                                         "captured_at": taken.isoformat()}, format="multipart")
        first.refresh_from_db()
        self.assertEqual(first.captured_at, taken)
        for raw in ["not a time", (timezone.now() + timedelta(hours=3)).isoformat(),
                    (timezone.now() - timedelta(days=5)).isoformat()]:
            checkin = WorkoutCheckIn.objects.create(user=self.user, started_at=timezone.now())
            self.client.post(detail(checkin), {"front": photo("f.jpg"), "rear": photo("r.jpg"), "captured_at": raw},
                             format="multipart")
            checkin.refresh_from_db()
            self.assertEqual(checkin.captured_at, checkin.posted_at)
        self.client.force_authenticate(self.friend)
        posts = self.client.get(reverse("friend-activity")).json()["check_ins"]
        self.assertIn(taken.isoformat()[:16], [post["captured_at"][:16] for post in posts])

    @patch("health.checkins.notify_checkin")
    def test_attach_recent_synced_workout_when_posting(self, notify):
        started = timezone.now() - timedelta(hours=1)
        session = {
            "exerciseType": "BIKING", "interval": {"startTime": started.isoformat()}, "activeDuration": "3600s",
            "metricsSummary": {"caloriesKcal": 500, "distanceMillimeters": 20000000},
        }
        HealthRecord.objects.create(user=self.user, recorded_on=timezone.localdate(started), data_type="exercise",
                                    value={"sessions": [session]})
        checkin = WorkoutCheckIn.objects.create(user=self.user, started_at=timezone.now())
        recent = self.client.get(reverse("check-ins")).json()["recent_workouts"]
        self.assertEqual(len(recent), 1)
        self.assertEqual(recent[0]["type"], "BIKING")
        detail = reverse("check-in-detail", args=[checkin.pk])
        bad = self.client.post(detail, {"front": photo("f.jpg"), "rear": photo("r.jpg"), "workout_key": "nope"}, format="multipart")
        self.assertEqual(bad.status_code, 400)
        response = self.client.post(detail, {
            "front": photo("f.jpg"), "rear": photo("r.jpg"), "workout_key": recent[0]["key"], "minutes": "10",
        }, format="multipart")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["linked_workout"])
        self.assertEqual(data["type"], "BIKING")
        self.assertEqual(data["results_source"], "synced")
        self.assertEqual(data["results"], {"minutes": 60, "calories": 500, "distance": 20})
        self.assertEqual(self.client.get(reverse("check-ins")).json()["recent_workouts"], [])

    @override_settings(DEBUG=True, WEB_PUSH_SUBJECT="mailto:notifications@example.com")
    @patch("health.workout_push.webpush")
    def test_push_subscription_and_notification_payload(self, webpush):
        url = reverse("workout-notifications")
        key = ec.generate_private_key(ec.SECP256R1()).public_key()
        payload = {
            "endpoint": "https://web.push.apple.com/example",
            "keys": {"p256dh": encoded(key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)),
                     "auth": encoded(b"1234567890123456")},
        }
        self.assertTrue(self.client.get(url).json()["public_key"])
        self.assertEqual(self.client.post(url, {**payload, "endpoint": "https://127.0.0.1/path"}, format="json").status_code, 400)
        self.assertEqual(self.client.post(url, payload, format="json").status_code, 201)
        notify_checkin(self.user.pk, 7)
        self.assertEqual(json.loads(webpush.call_args.kwargs["data"])["url"], "/?checkin=7")
        self.assertTrue(self.client.get(url, {"endpoint_hash": sha256(payload["endpoint"].encode()).hexdigest()}).json()["subscribed"])
        self.assertEqual(self.client.delete(url, {"endpoint": payload["endpoint"]}, format="json").status_code, 204)
        self.assertFalse(WorkoutPushSubscription.objects.exists())
