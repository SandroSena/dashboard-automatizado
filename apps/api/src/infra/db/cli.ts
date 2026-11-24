/**
 * `pnpm --filter @repo/api db:migrate | db:rollback [passos] | db:status`
 *
 * Usa DATABASE_URL_MIGRATOR (dono do schema). Depois de migrar, garante que o papel de
 * DATABASE_URL (API, sem BYPASSRLS) exista e seja membro de `financas_app`.
 */
import pg from 'pg';
import { loadDotEnv } from '../../config/env.js';
import { ensureAppRole, migrateDown, migrateUp, migrationStatus } from './migrator.js';

loadDotEnv();

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Defina ${name} (veja .env.example)`);
  return value;
}

async function main(): Promise<void> {
  const [command = 'migrate', arg] = process.argv.slice(2);
  const client = new pg.Client({ connectionString: required('DATABASE_URL_MIGRATOR') });
  await client.connect();
  const log = (m: string): void => {
    console.log(m);
  };
  try {
    if (command === 'migrate') {
      const done = await migrateUp(client, { log });
      console.log(done.length ? `${done.length} migração(ões) aplicada(s)` : 'Nada a aplicar');
      await ensureAppRole(client, required('DATABASE_URL'), log);
    } else if (command === 'rollback') {
      const steps = arg ? Number(arg) : 1;
      if (!Number.isInteger(steps) || steps < 1) throw new Error('Passos inválidos');
      const done = await migrateDown(client, { steps, log });
      console.log(done.length ? `${done.length} migração(ões) revertida(s)` : 'Nada a reverter');
    } else if (command === 'status') {
      for (const m of await migrationStatus(client)) {
        console.log(`${m.applied ? '[x]' : '[ ]'} ${m.tag}`);
      }
    } else {
      throw new Error(`Comando desconhecido: ${command}`);
    }
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
