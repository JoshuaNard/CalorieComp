# CalorieComp

I'm building CalorieComp as a Christmas present for my girlfriend's family, along with a few Fitbits. They're always finding a way to turn losing weight into a friendly competition, whether that means working out more, eating a little less, or seeing who can stick with a new routine the longest.

I wanted to give them a place to follow their progress and cheer each other on. The goal is to make it a little easier to build healthier habits together and keep them going after the holidays.

CalorieComp is an installable web app. Family members can sign in with Google and give it read-only access to their Google Health data, or connect an Oura Ring instead. It brings recent steps, distance, active energy burned, and sleep into one dashboard. They can add one another as friends, and each person's health records stay private to their account.

## Tech stack

- **Frontend** | React, TypeScript, Vite, and Ant Design, with Bun for package management
- **Backend** | Python, Django REST Framework, and PostgreSQL
- **Health integration** | Google OAuth and the Google Health API for Fitbit data, and the Oura API for Oura Rings

## Workout check-ins and notifications

Install the PWA to the iPhone Home Screen and enable workout alerts from the bell icon. Starting a check-in opens a live selfie camera and automatically switches to the rear camera after the first capture. Confirming the check-in posts both photos and their associated workout results to accepted friends. The results appear when the matching workout syncs.

The workout watcher syncs every linked account's health data about every five minutes, so friends see current numbers even when the owner hasn't opened the app. It also checks subscribed users for new exercise sessions to notify them about. Google Health workout availability depends on device synchronization, so a watch-start event can only prompt once the session is available to the API. Oura workouts arrive once the Oura app syncs the ring. Run `python backend/manage.py watch_workouts --once` for a single pass.

Development uses a stable development-only VAPID key. For production, `deploy/generate-secrets.sh` generates a dedicated P-256 private key for `WEB_PUSH_PRIVATE_KEY`; also set `WEB_PUSH_SUBJECT` (a real mailto or HTTPS contact). Keep that key stable across deployments and run the workout watcher alongside the API. HTTPS is required for camera and push features outside localhost.

## Deployment

Merging to `main` deploys to the Mac server automatically once CI passes. See [Deploying to the Mac server](docs/deployment.md) for the one-time server setup, Caddy and Cloudflare Tunnel configuration, backups and day-to-day operation.

## Reference

- [Health data fields](docs/health-data-fields.md)
