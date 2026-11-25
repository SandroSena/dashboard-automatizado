import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Banco **descartável** das capturas da Fase 7 (`docs/design/review/fase-7/`): `finance_fase7`
 * no Postgres de dev (:5432), recriado com as migrações + o seed a cada rodada e apagado no fim.
 * O banco de dev (`finance`) nunca é tocado.
 *
 * `FASE7_MODE=primeiro-mes` apaga tudo antes do mês corrente (lançamentos e acertos), as compras
 * parceladas e os orçamentos — é o "1º mês no app" da opção A (o seed tem histórico desde set/26).
 * `historico` (padrão) usa o seed como está.
 *
 * Uso: `node e2e/fase7-db.ts reset|drop` (Node 24 executa TS direto).
 */
export const FASE7_DB = 'finance_fase7';

export const fase7DbEnv = {
  DATABASE_URL: `postgres://financas_api:financas_api@localhost:5432/${FASE7_DB}`,
  DATABASE_URL_MIGRATOR: `postgres://finance:finance@localhost:5432/${FASE7_DB}`,
};

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

function run(command: string): void {
  execSync(command, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...fase7DbEnv } });
}

function psql(database: string, sql: string): void {
  run(
    `docker compose exec -T postgres psql -U finance -d ${database} -v ON_ERROR_STOP=1 -c "${sql}"`,
  );
}

export function resetFase7Db(): void {
  run('docker compose up -d --wait postgres');
  psql('postgres', `drop database if exists ${FASE7_DB} with (force)`);
  psql('postgres', `create database ${FASE7_DB}`);
  run('pnpm --filter @repo/api db:migrate');
  run('pnpm --filter @repo/api db:seed');
  if (process.env.FASE7_MODE === 'primeiro-mes') {
    // Mês corrente em São Paulo (a API conta "hoje" no mesmo fuso).
    const month = "date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date";
    psql(
      FASE7_DB,
      [
        `delete from transactions where occurred_on < ${month}`,
        'delete from transactions where installment_group_id is not null',
        `delete from settlements where settled_on < ${month}`,
        'delete from budgets',
      ].join('; '),
    );
  }
}

export function dropFase7Db(): void {
  psql('postgres', `drop database if exists ${FASE7_DB} with (force)`);
}

/** `globalTeardown` do `fase7.config.ts`. */
export default function teardown(): void {
  dropFase7Db();
}

const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const command = process.argv[2];
  if (command === 'reset') resetFase7Db();
  else if (command === 'drop') dropFase7Db();
  else throw new Error('uso: node e2e/fase7-db.ts reset|drop');
}
