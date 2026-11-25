import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Banco **descartável** das capturas do manual (`docs/manual/capturas.md`): `finance_manual` no
 * mesmo Postgres de dev (:5432), recriado do zero com as migrações + o seed a cada rodada e
 * apagado no fim. O banco de dev (`finance`) nunca é tocado — as capturas que destroem dados
 * (sair do casal, ex-membro, token, excluir conta) rodam só aqui.
 *
 * Uso: `node e2e/manual-db.ts reset|drop` (Node 24 executa TS direto). O `manual.config.ts`
 * chama `reset` antes de subir a API e usa o `default` (drop) como `globalTeardown`.
 */
export const MANUAL_DB = 'finance_manual';

export const manualDbEnv = {
  DATABASE_URL: `postgres://financas_api:financas_api@localhost:5432/${MANUAL_DB}`,
  DATABASE_URL_MIGRATOR: `postgres://finance:finance@localhost:5432/${MANUAL_DB}`,
};

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

function run(command: string): void {
  execSync(command, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...manualDbEnv } });
}

function psql(sql: string, database = 'postgres'): void {
  run(
    `docker compose exec -T postgres psql -U finance -d ${database} -v ON_ERROR_STOP=1 -c "${sql}"`,
  );
}

export function resetManualDb(): void {
  run('docker compose up -d --wait postgres');
  psql(`drop database if exists ${MANUAL_DB} with (force)`);
  psql(`create database ${MANUAL_DB}`);
  run('pnpm --filter @repo/api db:migrate');
  run('pnpm --filter @repo/api db:seed');
  if (process.env.MANUAL_MODE === 'primeiro-mes') {
    // "1º mês no app" (Fase 7): só o mês corrente em São Paulo, sem parcelas nem orçamentos —
    // a mesma regra do banco das capturas de revisão (`fase7-db.ts`).
    const month = "date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date";
    psql(
      [
        `delete from transactions where occurred_on < ${month}`,
        'delete from transactions where installment_group_id is not null',
        `delete from settlements where settled_on < ${month}`,
        'delete from budgets',
      ].join('; '),
      MANUAL_DB,
    );
  }
}

export function dropManualDb(): void {
  psql(`drop database if exists ${MANUAL_DB} with (force)`);
}

/** `globalTeardown` do `manual.config.ts`. */
export default function teardown(): void {
  dropManualDb();
}

const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const command = process.argv[2];
  if (command === 'reset') resetManualDb();
  else if (command === 'drop') dropManualDb();
  else throw new Error('uso: node e2e/manual-db.ts reset|drop');
}
