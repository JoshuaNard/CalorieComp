# CalorieComp

A friendly health competition app. The current frontend is a Vite + React + TypeScript PWA, managed with Bun and served on port 3000.

## Getting started

```sh
make install
make start
```

Open [http://localhost:3000](http://localhost:3000). `make build` creates the production PWA in `dist/`, and `make test` runs Vitest.

The frontend is currently a blank app shell. Fitbit/Google health data is not connected yet.

## Stack

- Vite, React, TypeScript
- Bun package manager and scripts
- Vitest
- `vite-plugin-pwa` for installability and offline app shell
- Port 3000


## Backend (Django + PostgreSQL)

The API lives in `backend/` and is served on port 8000. Settings are split into shared `config.settings.base`, local `config.settings.local`, and production `config.settings.production` modules. `make api` uses local settings; the ASGI/WSGI entrypoints default to production settings. Set `DJANGO_SETTINGS_MODULE` explicitly for production management commands.

### Local setup

Install [uv](https://docs.astral.sh/uv/getting-started/installation/) first. Copy `.env.example` to `.env`; its local host and CORS values are for development. Replace the commented sample domains with your actual domains for production and set `DJANGO_SETTINGS_MODULE=config.settings.production`. Then run:

```sh
cp .env.example .env
make api-install
make db-up
make api-migrate
make api
```

The health endpoint is available at [http://localhost:8000/api/health/](http://localhost:8000/api/health/). PostgreSQL is provided by `compose.yaml`; stop it with `make db-down`. Run Django's checks and tests with `make api-check` and `make api-test`. Python dependencies are pinned in `pyproject.toml`; `make api-install` generates `uv.lock` and syncs the environment.

### Next pieces needed for the product

This is a backend foundation, not the Fitbit integration yet. Before real users, add account authentication, Fitbit OAuth and encrypted token storage, background sync jobs, persistent normalized health records, and server-side competition scoring. You will also need Fitbit developer credentials and a production hosting/database setup. The PWA must never receive provider client secrets or refresh tokens.
