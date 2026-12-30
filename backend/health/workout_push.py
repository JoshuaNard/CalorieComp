import base64
import hashlib
import hmac
import json
import logging
from urllib.parse import urlsplit

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from django.conf import settings
from pywebpush import WebPushException, webpush
from requests import RequestException

from .models import WorkoutPushSubscription

logger = logging.getLogger(__name__)
P256_ORDER = int("FFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551", 16)


def encoded(value):
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def decoded(value):
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def push_key():
    if settings.WEB_PUSH_PRIVATE_KEY:
        value = settings.WEB_PUSH_PRIVATE_KEY.replace("\\n", "\n")
        if value.startswith("-----BEGIN"):
            key = serialization.load_pem_private_key(value.encode(), password=None)
        else:
            key = serialization.load_der_private_key(decoded(value), password=None)
        if not isinstance(key, ec.EllipticCurvePrivateKey) or not isinstance(key.curve, ec.SECP256R1):
            raise ValueError("Web Push requires a P-256 private key")
        return key
    if settings.DEBUG:
        digest = hmac.new(settings.SECRET_KEY.encode(), b"caloriecomp-development-web-push", hashlib.sha256).digest()
        return ec.derive_private_key(int.from_bytes(digest, "big") % (P256_ORDER - 1) + 1, ec.SECP256R1())
    return None


def public_key():
    key = push_key()
    if key is None or not settings.WEB_PUSH_SUBJECT:
        return None
    return encoded(key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))


def valid_endpoint(value):
    if not isinstance(value, str) or not value or len(value) > 2048:
        return False
    try:
        url = urlsplit(value)
        host = url.hostname or ""
        return (
            url.scheme == "https" and url.port in (None, 443) and not url.username and not url.password
            and not url.fragment and bool(url.path)
            and (host == "fcm.googleapis.com" or host == "updates.push.services.mozilla.com"
                 or host.endswith(".push.apple.com") or host.endswith(".notify.windows.com"))
        )
    except ValueError:
        return False


def valid_keys(p256dh, auth):
    if not isinstance(p256dh, str) or not isinstance(auth, str) or len(p256dh) > 128 or len(auth) > 64:
        return False
    try:
        public = decoded(p256dh)
        ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), public)
        return len(decoded(auth)) == 16
    except (ValueError, TypeError):
        return False


def notify_checkin(user_id, checkin_id):
    send_notification(user_id, {
        "title": "Workout check-in",
        "body": "Capture your workout from both sides of the camera.",
        "url": f"/?checkin={checkin_id}",
        "tag": f"workout-checkin-{checkin_id}",
    })


def notify_workout_ended(user_id, workout_id):
    send_notification(user_id, {
        "title": "Workout ended",
        "body": "It looked finished, so it was ended and posted. Open it to resume or edit.",
        "url": "/",
        "tag": f"workout-ended-{workout_id}",
    })


def send_notification(user_id, message):
    try:
        key = push_key()
    except (ValueError, TypeError):
        logger.warning("Workout notifications are not configured correctly")
        return
    if key is None or not settings.WEB_PUSH_SUBJECT:
        return
    private = encoded(key.private_bytes(serialization.Encoding.DER, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
    payload = json.dumps(message)
    for subscription in WorkoutPushSubscription.objects.filter(user_id=user_id):
        if not valid_endpoint(subscription.endpoint):
            subscription.delete()
            continue
        try:
            webpush(
                subscription_info={"endpoint": subscription.endpoint, "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth}},
                data=payload, vapid_private_key=private, vapid_claims={"sub": settings.WEB_PUSH_SUBJECT},
                ttl=900, timeout=5,
            )
        except WebPushException as exc:
            if exc.response is not None and exc.response.status_code in (404, 410):
                subscription.delete()
            else:
                logger.warning("Workout push delivery failed")
        except (RequestException, ValueError, TypeError):
            logger.warning("Workout push delivery failed")
