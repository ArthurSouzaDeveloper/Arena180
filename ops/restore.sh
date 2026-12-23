#!/bin/sh
# Restores a database backup made by ops/backup.sh. Run on the VPS:
#   sh ops/restore.sh backups/db-20261223-030000.sql.gz
# It stops the API, recreates the database from the file and starts it again.
set -eu
FILE="${1:?informe o arquivo de backup, ex.: backups/db-20261223-030000.sql.gz}"
COMPOSE="docker compose -f docker-compose.prod.yml --env-file .env.prod"

gzip -t "$FILE"
printf "Isso substitui TODO o banco atual pelo backup %s. Digite RESTAURAR para continuar: " "$FILE"
read -r answer
[ "$answer" = "RESTAURAR" ] || { echo "Cancelado."; exit 1; }

$COMPOSE stop backend
$COMPOSE exec -T postgres psql -U postgres -c "DROP DATABASE IF EXISTS gestquadra_restore_old;"
$COMPOSE exec -T postgres psql -U postgres -c "ALTER DATABASE gestquadra RENAME TO gestquadra_restore_old;"
$COMPOSE exec -T postgres psql -U postgres -c "CREATE DATABASE gestquadra;"
gunzip -c "$FILE" | $COMPOSE exec -T postgres psql -U postgres -d gestquadra -v ON_ERROR_STOP=1
$COMPOSE start backend
echo "Restaurado. O banco anterior ficou salvo como gestquadra_restore_old até você apagá-lo."
