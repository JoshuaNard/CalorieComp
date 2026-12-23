#!/usr/bin/env bash
# Dump the production database (accounts, health data and workout photos).
# launchd runs this nightly (com.joshnardone.caloriecomp.backup); it keeps the newest 14 dumps in
# ~/Sites/caloriecomp/backups. Copy dumps off the Mac too, e.g.
#   scp 'mac-server:Sites/caloriecomp/backups/*.dump' ./backups/
#
# Restore a dump with:
#   pg_restore --clean --if-exists -d "$DATABASE_URL" ~/Sites/caloriecomp/backups/<file>.dump
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

state="$HOME/Sites/caloriecomp"
url=$(grep -E '^DATABASE_URL=' "$state/caloriecomp.env" | head -n 1 | cut -d= -f2-)
if [ -z "$url" ]; then
  echo "DATABASE_URL is missing from $state/caloriecomp.env" >&2
  exit 1
fi

mkdir -p "$state/backups"
file="$state/backups/caloriecomp-$(date +%Y%m%d-%H%M%S).dump"
pg_dump --format=custom --file="$file.partial" "$url"
mv "$file.partial" "$file"
ls -1t "$state"/backups/caloriecomp-*.dump | tail -n +15 | while read -r old; do rm -- "$old"; done
echo "$file"
