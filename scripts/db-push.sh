#!/usr/bin/env bash
set -euo pipefail

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

DATABASE_URL_VALUE="${DATABASE_URL:-file:./dev.db}"
DB_PATH="${DATABASE_URL_VALUE#file:}"
if [[ "$DB_PATH" == ./* ]]; then
  DB_PATH="prisma/${DB_PATH#./}"
fi
mkdir -p "$(dirname "$DB_PATH")"

TMP_SQL="$(mktemp)"
trap 'rm -f "$TMP_SQL"' EXIT

npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > "$TMP_SQL"

sed \
  -e 's/^CREATE TABLE /CREATE TABLE IF NOT EXISTS /' \
  -e 's/^CREATE UNIQUE INDEX /CREATE UNIQUE INDEX IF NOT EXISTS /' \
  -e 's/^CREATE INDEX /CREATE INDEX IF NOT EXISTS /' \
  "$TMP_SQL" | sqlite3 "$DB_PATH"

npx prisma generate --schema prisma/schema.prisma >/dev/null

echo "Database schema synced at $DB_PATH"
