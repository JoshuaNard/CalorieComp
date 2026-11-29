# CalorieComp

A friendly health competition app. The current frontend is a Vite + React + TypeScript PWA, managed with Bun and served on port 3000.

## Getting started

```sh
make install
make start
```

Open [http://localhost:3000](http://localhost:3000). `make build` creates the production PWA in `dist/`, and `make test` runs Vitest.

The frontend provides account registration/sign-in, Google Health connection, recent data sync, and friend request management. Fitbit/Google Health values appear after a real provider connection and sync.

## Stack

- Vite, React, TypeScript
- Bun package manager and scripts
- Vitest
- `vite-plugin-pwa` for installability and offline app shell
- Port 3000


## Backend (Django + PostgreSQL)

The API lives in `backend/` and is served on port 8000. Settings are split into shared `config.settings.base`, local `config.settings.local`, and production `config.settings.production` modules. `make api` uses local settings; the ASGI/WSGI entrypoints default to production settings. Set `DJANGO_SETTINGS_MODULE` explicitly for production management commands.

### Local setup

Install [uv](https://docs.astral.sh/uv/getting-started/installation/) first. Copy `.env.example` to `.env`; its local host and CORS values are for development. Replace the commented sample domains with your actual domains for production and set `DJANGO_SETTINGS_MODULE=config.settings.production`. To run locally, configure the Google Health credentials below, then start PostgreSQL and migrate:

```sh
cp .env.example .env
make api-install
make db-up
make api-migrate
```

In separate terminals run `make api` and `make start`. The web app is at port 3000 and proxies `/api` requests to Django at port 8000.

The health endpoint is available at [http://localhost:8000/api/health/](http://localhost:8000/api/health/). PostgreSQL is provided by `compose.yaml`; stop it with `make db-down`. Run Django's checks and tests with `make api-check` and `make api-test`. Python dependencies are pinned in `pyproject.toml`; `make api-install` generates `uv.lock` and syncs the environment.

### Google Health / Fitbit setup

Fitbit's legacy Web API has been turned off. Fitbit device data is now accessed through the Google Health API and Google OAuth. Create a Google Cloud project, enable Google Health API, create a Web application OAuth client, and add the callback URL from `GOOGLE_HEALTH_REDIRECT_URI` to its authorized redirect URIs. Add your Google account as a test user while the consent screen is in Testing. The Google Health profile must already be linked to that Google account in the Google Health app.

Set `GOOGLE_HEALTH_CLIENT_ID` and `GOOGLE_HEALTH_CLIENT_SECRET` in `.env`. Generate a token encryption key with:

```sh
uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Put the result in `GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY`. Keep it stable and private; changing it makes stored provider tokens unreadable.

### Try the API locally

Register a local account in the app at [http://localhost:3000](http://localhost:3000), or call the API directly. Save the returned token for API requests:

```sh
curl -X POST http://localhost:8000/api/auth/register/ \
  -H 'Content-Type: application/json' \
  -d '{"username":"jordan","password":"a-long-local-password"}'
```

Use the returned token as `Authorization: Token <token>`. Request the Google authorization URL:

```sh
curl http://localhost:8000/api/providers/google-health/connect/ \
  -H 'Authorization: Token <token>'
```

Open `authorization_url` in a browser, approve the requested scopes, and Google returns to the configured callback. Then sync and read a date range:

```sh
curl -X POST http://localhost:8000/api/providers/google-health/sync/ \
  -H 'Authorization: Token <token>' -H 'Content-Type: application/json' \
  -d '{"start":"2026-11-01","end":"2026-11-07"}'

curl 'http://localhost:8000/api/health-data/?start=2026-11-01&end=2026-11-07' \
  -H 'Authorization: Token <token>'
```

The API currently syncs daily steps, distance, active energy, and sleep sessions. It stores provider tokens encrypted and scopes health records to the signed-in account. Friend requests are sent by username with `POST /api/friends/requests/`, accepted or declined by the recipient at `/api/friends/requests/<id>/respond/`, and listed through `GET /api/friends/`. Friendships do not currently expose a person's health data.

Register/login are API endpoints (`/api/auth/register/`, `/api/auth/login/`) that return a token. Send it in the `Authorization` header for authenticated API calls. Run the backend suite with `make api-test` (it uses an in-memory SQLite database, so PostgreSQL is not required for tests); Google responses are mocked. Run the frontend suite with `bun run test`. A real provider connection requires the Cloud OAuth setup above. Before production, replace the local token-based browser storage with a reviewed session strategy and complete Google Health API approval, hosting, and privacy/consent UX.
