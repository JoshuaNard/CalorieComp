#!/usr/bin/env bash
# Print fresh production secrets for caloriecomp.env. Needs only openssl (built into macOS).
set -euo pipefail

urlsafe() { tr '+/' '-_' | tr -d '=\n'; }

echo "DJANGO_SECRET_KEY=$(openssl rand -base64 48 | urlsafe)"
echo "DATABASE_PASSWORD=$(openssl rand -hex 24)   # use in DATABASE_URL and when creating the role"
# Fernet keys are 32 random bytes, base64url-encoded with padding.
echo "GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY=$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '\n')"
# Web Push (VAPID) needs a P-256 private key as base64url PKCS8 DER.
echo "WEB_PUSH_PRIVATE_KEY=$(openssl ecparam -name prime256v1 -genkey -noout \
  | openssl pkcs8 -topk8 -nocrypt -outform DER | openssl base64 -A | urlsafe)"
