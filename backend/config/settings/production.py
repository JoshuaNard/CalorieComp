from .base import *  # noqa: F403
from .base import env
from django.core.exceptions import ImproperlyConfigured

DEBUG = False

SECRET_KEY = env("DJANGO_SECRET_KEY", default="")
if len(SECRET_KEY) < 40 or SECRET_KEY.startswith(("unsafe-", "replace-")):
    raise ImproperlyConfigured("DJANGO_SECRET_KEY must be set to a long random value in production")
if not GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY:  # noqa: F405
    raise ImproperlyConfigured("GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY must be set in production")

ALLOWED_HOSTS = env.list("DJANGO_ALLOWED_HOSTS")
# The web app and API share one origin behind Caddy, so cross-origin access stays off by default.
CORS_ALLOWED_ORIGINS = env.list("CORS_ALLOWED_ORIGINS", default=[])
CSRF_TRUSTED_ORIGINS = env.list("CSRF_TRUSTED_ORIGINS", default=[f"https://{host}" for host in ALLOWED_HOSTS])

# Caddy terminates HTTPS and forwards the original scheme.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = env.bool("DJANGO_SECURE_SSL_REDIRECT", default=True)
SECURE_HSTS_SECONDS = env.int("DJANGO_SECURE_HSTS_SECONDS", default=86400)
# HSTS covers only this host; other subdomains of the domain may not serve HTTPS.
SILENCED_SYSTEM_CHECKS = ["security.W005", "security.W021"]
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"

# Shared by every gunicorn worker, so login throttles hold across processes.
# The table is created by `manage.py createcachetable` when the API starts.
CACHES = {"default": {"BACKEND": "django.core.cache.backends.db.DatabaseCache", "LOCATION": "django_cache"}}

REST_FRAMEWORK = {
    **REST_FRAMEWORK,  # noqa: F405
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    # Caddy is the one proxy in front of Django; use the client address it forwards.
    "NUM_PROXIES": 1,
}

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": env("DJANGO_LOG_LEVEL", default="WARNING")},
}
