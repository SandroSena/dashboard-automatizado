#!/usr/bin/env bash
# Backup lógico com pg_dump -Fc (formato custom, comprimido) em backups/ (fora do git).
#
# Uso:
#   scripts/backup.sh                                   # banco dev do docker compose (:5432)
#   scripts/backup.sh "$DATABASE_URL_MIGRATOR"          # qualquer Postgres (ex.: Neon, URL direta)
#   scripts/backup.sh --env-from .env.production.local  # = pnpm db:backup:prod
#
# --env-from lê DATABASE_URL_MIGRATOR **só** desse arquivo (relativo à raiz; nem o .env de dev
# nem o ambiente do shell entram), como o `db:migrate:prod`, e exige: host não local,
# sslmode=require/verify-*, URL direta (sem "-pooler" — PgBouncer em modo transação não serve
# para pg_dump). O arquivo sai como backups/<banco>-<rótulo>-<data>.dump.
#
# O pg_dump/pg_restore rodam num container descartável `postgres:18.7-alpine` (cliente 18 lê
# servidores 17 — dev — e 18 — Neon; pg_dump recusa servidor mais novo que ele). Sem instalar
# cliente no Windows. `localhost`/`127.0.0.1` viram `host.docker.internal` dentro do container.
# A URL vai ao container por variável de ambiente (não aparece na linha de comando).
# PG_IMAGE troca a imagem; PG_LOCAL=1 usa o pg_dump instalado na máquina.
set -euo pipefail

cd "$(dirname "$0")/.."
PG_IMAGE="${PG_IMAGE:-postgres:18.7-alpine}"
LABEL=""

if [ "${1:-}" = "--env-from" ]; then
  ENV_FILE="${2:?--env-from exige um arquivo}"
  [ -f "$ENV_FILE" ] || { echo "Arquivo não encontrado: $ENV_FILE" >&2; exit 1; }
  # Lê e valida com o parser do Node (sem `source`: o arquivo não é executado).
  URL="$(node -e '
    const { parseEnv } = require("node:util");
    const env = parseEnv(require("node:fs").readFileSync(process.argv[1], "utf8"));
    const raw = env.DATABASE_URL_MIGRATOR;
    if (!raw) { console.error("Defina DATABASE_URL_MIGRATOR em " + process.argv[1]); process.exit(1); }
    const u = new URL(raw);
    if (["localhost", "127.0.0.1", "::1", "[::1]"].includes(u.hostname)) {
      console.error("DATABASE_URL_MIGRATOR aponta para banco local"); process.exit(1);
    }
    if (!["require", "verify-ca", "verify-full"].includes(u.searchParams.get("sslmode") ?? "")) {
      console.error("DATABASE_URL_MIGRATOR precisa de sslmode=require (ou verify-full)"); process.exit(1);
    }
    if (u.hostname.includes("-pooler")) {
      console.error("DATABASE_URL_MIGRATOR deve ser a URL direta (sem \"-pooler\")"); process.exit(1);
    }
    process.stdout.write(raw);
  ' "$ENV_FILE")"
  LABEL="$(basename "$ENV_FILE" | sed -E 's/^\.env\.?//; s/\.local$//')"
else
  URL="${1:-postgres://finance:finance@localhost:5432/finance}"
fi

mkdir -p backups
STAMP="$(date +%Y%m%d-%H%M%S)"
NAME="$(printf '%s' "$URL" | sed -E 's#.*/([^/?]+)(\?.*)?$#\1#')"
OUT="backups/${NAME}${LABEL:+-$LABEL}-${STAMP}.dump"

# Dentro do container, "localhost" é o próprio container: aponta para a máquina (Docker Desktop
# resolve host.docker.internal; no Linux o --add-host abaixo cria o nome).
DOCKER_URL="$(printf '%s' "$URL" | sed -E 's#@(localhost|127\.0\.0\.1)([:/])#@host.docker.internal\2#')"

pg_in_docker() {
  DUMP_URL="$DOCKER_URL" docker run --rm -i --add-host=host.docker.internal:host-gateway \
    -e DUMP_URL -e PGSSLROOTCERT=system "$PG_IMAGE" sh -c "$1"
}

cleanup_partial() { rm -f "$OUT"; }
trap cleanup_partial ERR

if [ "${PG_LOCAL:-0}" = "1" ]; then
  pg_dump -Fc --no-password --dbname "$URL" > "$OUT"
  pg_restore --list "$OUT" > /dev/null
else
  pg_in_docker 'exec pg_dump -Fc --no-password --dbname "$DUMP_URL"' > "$OUT"
  # Confere se o arquivo é um dump válido (lista o índice do arquivo).
  docker run --rm -i "$PG_IMAGE" pg_restore --list < "$OUT" > /dev/null
fi
trap - ERR

echo "Backup salvo em $OUT ($(wc -c < "$OUT" | tr -d ' ') bytes)"
