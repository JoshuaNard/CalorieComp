# CalorieComp

A friendly health competition app. The current frontend is a Vite + React + TypeScript PWA, managed with Bun and served on port 3000.

## Getting started

```sh
make install
make start
```

Open [http://localhost:3000](http://localhost:3000). `bun run build` creates the production PWA in `dist/`, and `make test` runs Vitest.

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

Install Bun, uv, and Docker Compose. Copy `.env.example` to `.env`; set the local Django secret and Google Health OAuth credentials if you plan to test a real provider connection. Then run:

```sh
cp .env.example .env
make api-install
make install
```

Generate a token encryption key and put it in `.env`:

```sh
uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Put the result in `GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY` in `.env`. Keep it stable and private; changing it makes stored provider tokens unreadable.

Build and start the Django API and PostgreSQL containers with:

```sh
make build-up
```

The API runs on port 8000. Database migrations run automatically when the API container starts. In another terminal, run `make start` to start the Vite app on port 3000. The frontend proxies `/api` requests to Django.

Use `make shell` to open a shell in the running API container and `make down` to stop the containers. `make down` preserves the PostgreSQL volume. The database alone can be started with `make db-up`.

The health endpoint is available at [http://localhost:8000/api/health/](http://localhost:8000/api/health/). Use `make api-test` for backend tests (SQLite, mocked Google responses), `bun run test` for frontend tests, and `make api-check` for Django checks. `make api-install` prepares the host uv environment for tests and checks.

### Google Health / Fitbit setup

Visitors choose **Sign in with Google**, select an account, and grant CalorieComp read-only Google Health access. CalorieComp then imports the last seven days of available records. Visitors need a Google Health profile linked to that account for Google to provide data. Existing CalorieComp users can also connect Google Health from the dashboard to keep their current account.

#### Website launch

1. In your production Google Cloud project, enable **Google Health API** and create a **Web application** OAuth client for your website. Set the Google Auth Platform audience to **External** and declare the three read-only Health scopes in `.env.example` under **Data Access**.
2. Register the exact HTTPS callback URI, such as `https://your-site.example/api/providers/google-health/callback/`. Serve the API through the website's `/api` route so the OAuth callback can use the same browser session.
3. Complete the production consent screen, including the app's homepage and privacy policy, and submit it for Google's restricted-scope verification. Publish the production OAuth configuration for visitors to sign in without being on a test-user list. [Google Health app verification](https://developers.google.com/health/app-verification)
4. On the backend, set `GOOGLE_HEALTH_CLIENT_ID`, `GOOGLE_HEALTH_CLIENT_SECRET`, `GOOGLE_HEALTH_REDIRECT_URI`, `GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY`, and `WEB_APP_URL`. Apply database migrations during deployment. Keep the OAuth secret and encryption key server-side.

#### Local development

Use a separate Google Cloud project and OAuth client in **Testing**. Add developer accounts as test users, register `http://localhost:8000/api/providers/google-health/callback/`, and open the PWA at `http://localhost:3000`. Set the development credentials in `.env` and start the backend with `docker compose up -d api`. The API container applies migrations at startup. Refresh tokens for Health scopes expire after seven days in Testing. [Google Health OAuth setup](https://developers.google.com/health/setup) · [Token expiration](https://developers.google.com/identity/protocols/oauth2#expiration)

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
