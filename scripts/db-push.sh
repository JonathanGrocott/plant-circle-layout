#!/usr/bin/env bash
set -euo pipefail

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is required (Neon URL on Vercel, or local Postgres URL for offline testing)." >&2
  exit 1
fi

if [[ "${DATABASE_URL}" == file:* ]]; then
  echo "SQLite DATABASE_URL is no longer supported in this project." >&2
  echo "Use Postgres (Neon on Vercel, or local Postgres for offline testing)." >&2
  exit 1
fi

npx prisma db push --schema prisma/schema.prisma

npx prisma generate --schema prisma/schema.prisma >/dev/null

echo "Database schema synced via Prisma db push"
