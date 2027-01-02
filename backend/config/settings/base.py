from pathlib import Path

import environ

BASE_DIR = Path(__file__).resolve().parents[2]
ROOT_DIR = BASE_DIR.parent

env = environ.Env()
env_file = ROOT_DIR / ".env"
if env_file.exists():
    environ.Env.read_env(env_file)

SECRET_KEY = env("DJANGO_SECRET_KEY", default="unsafe-development-key-change-me")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "rest_framework.authtoken",
    "health",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

DATABASES = {
    "default": env.db(
        "DATABASE_URL",
        default="postgres://caloriecomp:caloriecomp@localhost:5432/caloriecomp",
    )
}
DATABASES["default"]["CONN_MAX_AGE"] = 60

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True
STATIC_URL = "static/"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.TokenAuthentication",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "login": env("LOGIN_THROTTLE_RATE", default="20/hour"),
        "signup": env("SIGNUP_THROTTLE_RATE", default="20/hour"),
        "password": env("PASSWORD_THROTTLE_RATE", default="10/hour"),
    },
}

# When set, creating an account with a password requires this code. Share it with the people you invite.
SIGNUP_INVITE_CODE = env("SIGNUP_INVITE_CODE", default="")

GOOGLE_HEALTH_CLIENT_ID = env("GOOGLE_HEALTH_CLIENT_ID", default="")
GOOGLE_HEALTH_CLIENT_SECRET = env("GOOGLE_HEALTH_CLIENT_SECRET", default="")
GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY = env("GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY", default="")
GOOGLE_HEALTH_REDIRECT_URI = env(
    "GOOGLE_HEALTH_REDIRECT_URI",
    default="http://localhost:8000/api/providers/google-health/callback/",
)
WEB_APP_URL = env("WEB_APP_URL", default="http://localhost:3000/")
GOOGLE_HEALTH_SCOPES = env.list(
    "GOOGLE_HEALTH_SCOPES",
    default=[
        "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
        "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
        "https://www.googleapis.com/auth/googlehealth.sleep.readonly",
    ],
)
GOOGLE_HEALTH_DATA_TYPES = env.list(
    "GOOGLE_HEALTH_DATA_TYPES",
    default=["steps", "distance", "active-energy-burned", "sleep"],
)

OURA_CLIENT_ID = env("OURA_CLIENT_ID", default="")
OURA_CLIENT_SECRET = env("OURA_CLIENT_SECRET", default="")
OURA_REDIRECT_URI = env("OURA_REDIRECT_URI", default="http://localhost:8000/api/providers/oura/callback/")

WEB_PUSH_PRIVATE_KEY = env("WEB_PUSH_PRIVATE_KEY", default="")
WEB_PUSH_SUBJECT = env("WEB_PUSH_SUBJECT", default="")
