#!/bin/sh
# Daily backup of the Arena180 database and uploaded images.
# Runs inside the "backup" service of docker-compose.prod.yml.
# Files land in /backups (mounted from /opt/gestquadra/backups on the VPS)
# and are kept for BACKUP_KEEP_DAYS days.
set -eu

KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
INTERVAL_SECONDS="${BACKUP_INTERVAL_SECONDS:-86400}"

run_backup() {
  stamp=$(date -u +%Y%m%d-%H%M%S)
  tmp="/backups/.db-$stamp.sql.gz.partial"
  # Write to a temporary name first so a crash never leaves a truncated file
  # that looks like a valid backup.
  pg_dump --no-owner --no-privileges | gzip -9 > "$tmp"
  gzip -t "$tmp"
  mv "$tmp" "/backups/db-$stamp.sql.gz"
  tar -czf "/backups/uploads-$stamp.tar.gz" -C /uploads .
  find /backups -name 'db-*.sql.gz' -mtime "+$KEEP_DAYS" -delete
  find /backups -name 'uploads-*.tar.gz' -mtime "+$KEEP_DAYS" -delete
  find /backups -name '.db-*.partial' -delete
  date -u +%Y-%m-%dT%H:%M:%SZ > /backups/last-success
  echo "backup ok: db-$stamp.sql.gz"
}

while true; do
  run_backup || echo "backup FAILED at $(date -u +%Y-%m-%dT%H:%M:%SZ)" >&2
  sleep "$INTERVAL_SECONDS"
done
