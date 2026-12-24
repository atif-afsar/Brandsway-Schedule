#!/bin/bash
# Saves the database and pictures every night and keeps 14 days. Run by /etc/cron.d/brandsway-schedule.
set -euo pipefail
umask 077
cd /opt/brandsway-schedule
mkdir -p backups
name="backups/$(date -u +%Y-%m-%d_%H%M%S)"
trap 'rm -rf "$name.part"' EXIT
mkdir "$name.part"
docker compose exec -T db pg_dump -U postgres -Fc brandsway > "$name.part/database.dump"
# A broken file must never count as a backup.
docker compose exec -T db pg_restore --list < "$name.part/database.dump" > /dev/null
tar -czf "$name.part/uploads.tar.gz" uploads
mv "$name.part" "$name"
find backups -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} +
echo "$(date -u +%FT%TZ) saved $name ($(du -sh "$name" | cut -f1))"
