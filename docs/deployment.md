# Deploying to the Mac server

CalorieComp runs on the Mac server the same way comp4960 does:

- **Cloudflare Tunnel** serves your public domain over HTTPS and forwards it to Caddy.
- **Caddy** (its own instance) serves the React app on `127.0.0.1:3002` and sends `/api/*` to Django.
- **gunicorn** runs Django on `127.0.0.1:8001`, kept running by a **launchd** agent. A second agent runs the workout watcher, and a third backs up the database every night.
- **PostgreSQL** (Homebrew) stores everything, including workout photos.
- **GitHub Actions** deploys automatically. When CI passes on `main`, a runner on the Mac runs `deploy/deploy.py`. The script stages the release in `~/Sites/caloriecomp/releases/`, runs the migrations, switches `~/Sites/caloriecomp/current` to the new release and restarts the services. If the health check fails, it rolls back.

comp4960 already uses ports 3001 and 8000, so CalorieComp uses 3002 and 8001.

## One-time setup on the Mac

Run these on the server over SSH. Steps 1–3 can be skipped for anything comp4960 already installed.

### 1. Tools

```bash
brew install uv caddy cloudflared postgresql@16
brew services start postgresql@16
```

Keep the Mac awake: in System Settings → Energy, turn on **Prevent automatic sleeping** and **Start up automatically after a power failure**.

### 2. Database

```bash
./deploy/generate-secrets.sh        # from a checkout of this repo; prints every secret you need
createuser caloriecomp --pwprompt   # paste DATABASE_PASSWORD from the output above
createdb --owner caloriecomp caloriecomp
```

### 3. Settings

```bash
mkdir -p ~/Sites/caloriecomp
cp deploy/caloriecomp.env.example ~/Sites/caloriecomp/caloriecomp.env
chmod 600 ~/Sites/caloriecomp/caloriecomp.env
```

Fill in `~/Sites/caloriecomp/caloriecomp.env`:

- Your domain, in `DJANGO_ALLOWED_HOSTS`, `WEB_APP_URL`, `GOOGLE_HEALTH_REDIRECT_URI` and `OURA_REDIRECT_URI`.
- `DATABASE_URL`, using the database password.
- The generated secrets.
- `WEB_PUSH_SUBJECT`, as a `mailto:` address you check.
- A `SIGNUP_INVITE_CODE` to give your friends.
- The Google client ID and secret.
- The Oura client ID and secret, if anyone wears an Oura Ring (see step 8).

Deploys never create or change this file. Each release links to it.

### 4. Caddy

Nothing to set up. CalorieComp runs its own Caddy (`com.joshnardone.caloriecomp.web`), just as the josh-web-apps and beam sites run theirs. It uses [`deploy/Caddyfile`](../deploy/Caddyfile) from the active release, so Caddy changes ship and reload with each deploy. It listens only on `127.0.0.1:3002`, with its admin API off.

### 5. Cloudflare Tunnel

The tunnel on this Mac is managed in the Cloudflare dashboard. Go to Zero Trust → Networks → Tunnels → your tunnel → Public Hostname, and add `caloriecomp.joshnardone.com` pointing at `http://127.0.0.1:3002`.
Leave the Host header unchanged; don't set `httpHostHeader`, because Django checks it against `DJANGO_ALLOWED_HOSTS`. In the domain's SSL/TLS settings, turn on **Always Use HTTPS**.

### 6. GitHub Actions runner

GitHub runners belong to one repository, so CalorieComp needs its own runner, separate from comp4960's.

In GitHub, open **JoshuaNard/CalorieComp → Settings → Actions → Runners → New self-hosted runner** and choose macOS ARM64. Follow the download and `config.sh` steps in a new folder, for example `~/actions-runner-caloriecomp`. When it asks for labels, add `caloriecomp-production`. Then install it as a service so it survives reboots:

```bash
cd ~/actions-runner-caloriecomp
./svc.sh install && ./svc.sh start
```

This repository is public. The CD workflow runs only after CI passes on a push to `main` in this repository, never for pull requests or forks. Keep it that way, and don't add `self-hosted` to any workflow that runs on `pull_request`. Under **Settings → Actions → General**, also set "Fork pull request workflows" to **Require approval for all outside collaborators**.

### 7. Google Cloud

On the OAuth client used for Google Health, add the authorized redirect URI `https://<your domain>/api/providers/google-health/callback/`. Sign-in and Health linking both use it.

While the OAuth app is in **Testing**:

- Add each friend's Google account under **Audience → Test users**.
- Expect Google's refresh tokens to expire after about 7 days, which means relinking Google Health each week. Publishing the app (with verification for the Health scopes) removes that limit.

### 8. Oura (optional)

Create an API application in [Oura's developer portal](https://cloud.ouraring.com/oauth/applications) with the redirect URI `https://<your domain>/api/providers/oura/callback/`, plus `http://localhost:8000/api/providers/oura/callback/` for development. Under **Scopes**, check only Daily and Workout (both required), plus Heartrate, SpO2 and Heart Health: CalorieComp asks each person for every scope checked there. Put its client ID and secret in `caloriecomp.env`, then restart the API and the watcher. The Oura option stays hidden until both are set.

- Oura limits an application to 10 users until it approves it.
- Gen3 and newer rings need an active Oura Membership for API access.

## Deploying

Merge to `main`. CI runs the tests and builds the frontend, and CD deploys that exact build to the Mac. Watch it under the repository's **Actions** tab.

The first deploy loads the launchd agents (`com.joshnardone.caloriecomp.api`, `.watcher`, `.web` and `.backup`). Later deploys reload any agent whose definition changed.

## Operating it

| Task | Command (on the Mac) |
| --- | --- |
| Logs | `tail -f ~/Sites/caloriecomp/logs/api.error.log` (also `watcher.*`, `web.*`, `backup.*`) |
| Service status | `launchctl print gui/$(id -u)/com.joshnardone.caloriecomp.api \| grep state` |
| Restart the API | `launchctl kickstart -k gui/$(id -u)/com.joshnardone.caloriecomp.api` |
| Restart the watcher | `launchctl kickstart -k gui/$(id -u)/com.joshnardone.caloriecomp.watcher` |
| Active release | `readlink ~/Sites/caloriecomp/current` |
| Roll back by hand | `ln -sfn ~/Sites/caloriecomp/releases/<older release> ~/Sites/caloriecomp/current`, then restart the API and watcher |
| Django shell | `cd ~/Sites/caloriecomp/current && DJANGO_SETTINGS_MODULE=config.settings.production .venv/bin/python backend/manage.py shell` |
| Back up now | `~/Sites/caloriecomp/current/deploy/backup.sh` |

Rolling back changes the code, not the database. If a release added migrations, check that the older code still works with the newer schema.

### Backups

The backup agent runs `deploy/backup.sh` at 3:30 AM and keeps the 14 newest dumps in `~/Sites/caloriecomp/backups`. Photos live in the database, so these dumps contain everything. Copy them off the Mac regularly, for example from your own machine:

```bash
scp 'mac-server:Sites/caloriecomp/backups/*.dump' ./caloriecomp-backups/
```

To restore a dump:

```bash
pg_restore --clean --if-exists -d "$DATABASE_URL" ~/Sites/caloriecomp/backups/<file>.dump
```

Test a restore into a scratch database (`createdb caloriecomp_restore_test`) once, so you know it works before you need it.
