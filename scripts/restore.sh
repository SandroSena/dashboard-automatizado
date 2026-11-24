#!/usr/bin/env bash
# Restaura um backup de scripts/backup.sh com pg_restore --clean --if-exists.
#
# Uso:
#   scripts/restore.sh backups/finance-20261124-120000.dump            # banco dev
#   scripts/restore.sh <arquivo> "$DATABASE_URL_MIGRATOR" [--yes]        # outro banco
#
# ATENÇÃO: substitui os objetos/dados do banco de destino. Use o papel dono (migrador).
# Papéis são globais do cluster e não vão no dump: rode `pnpm --filter @repo/api db:migrate`
# antes (cria `financas_app` e o papel da API) se o destino for um cluster novo.
set -euo pipefail

cd "$(dirname "$0")/.."
FILE="${1:?Informe o arquivo .dump}"
URL="${2:-postgres://finance:finance@localhost:5432/finance}"
YES="${3:-}"
[ -f "$FILE" ] || { echo "Arquivo não encontrado: $FILE" >&2; exit 1; }

SAFE_URL="$(printf '%s' "$URL" | sed -E 's#//([^:@/]+):[^@]*@#//\1:***@#')"
if [ "$YES" != "--yes" ]; then
  read -r -p "Isto substitui os dados de ${SAFE_URL}. Continuar? [s/N] " answer
  case "$answer" in s|S|sim|SIM) ;; *) echo "Cancelado."; exit 1 ;; esac
fi

if [ "${PG_LOCAL:-0}" = "1" ]; then
  pg_restore --clean --if-exists --exit-on-error --single-transaction --no-password --dbname "$URL" "$FILE"
else
  docker compose exec -T postgres pg_restore --clean --if-exists --exit-on-error --single-transaction \
    --no-password --dbname "$URL" < "$FILE"
fi

echo "Restaurado ${FILE} em ${SAFE_URL}"
