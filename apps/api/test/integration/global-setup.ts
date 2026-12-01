import pg from 'pg';
import { ensureAppRole, migrateDown, migrateUp } from '../../src/infra/db/migrator.js';
import { TEST_DATABASE_URL, TEST_DATABASE_URL_MIGRATOR } from '../support/test-config.js';

/**
 * Antes da suíte: reverte tudo (exercita os _down_) e reaplica todas as migrações no banco de
 * teste; garante o papel da API sem BYPASSRLS.
 */
export default async function setup(): Promise<void> {
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL_MIGRATOR });
  try {
    await client.connect();
  } catch (err) {
    throw new Error(
      `Postgres de teste indisponível em ${new URL(TEST_DATABASE_URL_MIGRATOR).host} — rode \`pnpm db:up\`. (${String(err)})`,
      { cause: err },
    );
  }
  try {
    // O down da 0016 recusa reverter com receitas recorrentes (proteção contra perda de dados em
    // produção — ADR 0027, revisão 2026-12-01). Aqui o banco é descartável: tira as que a rodada
    // anterior deixou, para os _down_ seguirem exercitados até o início.
    const leftover = await client.query<{ t: string | null }>(
      "select to_regclass('public.recurring_expenses')::text as t",
    );
    if (leftover.rows[0]?.t) {
      await client.query("delete from public.recurring_expenses where type <> 'expense'");
    }
    await migrateDown(client, { steps: Number.MAX_SAFE_INTEGER });
    await migrateUp(client);
    await ensureAppRole(client, TEST_DATABASE_URL);
  } finally {
    await client.end();
  }
}
