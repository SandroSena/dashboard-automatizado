#!/usr/bin/env bash
# Backup lógico com pg_dump -Fc (formato custom, comprimido) em backups/ (fora do git).
#
# Uso:
#   scripts/backup.sh                 # banco dev do docker compose
#   scripts/backup.sh "$DATABASE_URL_MIGRATOR"   # qualquer Postgres (ex.: Neon, URL direta)
#
# O pg_dump roda dentro do container `postgres` (mesma versão major do servidor, sem precisar
# instalar cliente no Windows). Defina PG_LOCAL=1 para usar o pg_dump instalado na máquina.
set -euo pipefail

cd "$(dirname "$0")/.."
URL="${1:-postgres://finance:finance@localhost:5432/finance}"
mkdir -p backups
STAMP="$(date +%Y%m%d-%H%M%S)"
NAME="$(printf '%s' "$URL" | sed -E 's#.*/([^/?]+)(\?.*)?$#\1#')"
OUT="backups/${NAME}-${STAMP}.dump"

if [ "${PG_LOCAL:-0}" = "1" ]; then
  pg_dump -Fc --no-password --dbname "$URL" > "$OUT"
else
  docker compose exec -T postgres pg_dump -Fc --no-password --dbname "$URL" > "$OUT"
fi

# Confere se o arquivo é um dump válido (lista o índice do arquivo).
if [ "${PG_LOCAL:-0}" = "1" ]; then
  pg_restore --list "$OUT" > /dev/null
else
  docker compose exec -T postgres pg_restore --list < "$OUT" > /dev/null
fi

echo "Backup salvo em $OUT ($(wc -c < "$OUT" | tr -d ' ') bytes)"
