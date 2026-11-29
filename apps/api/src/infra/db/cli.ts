/**
 * `pnpm --filter @repo/api db:migrate | db:rollback [passos] | db:status | db:verify | db:cleanup`
 *
 * Usa DATABASE_URL_MIGRATOR (dono do schema). Depois de migrar, garante que o papel de
 * DATABASE_URL (API, sem BYPASSRLS) exista e seja membro de `financas_app`. `verify` conecta
 * **como a API** (DATABASE_URL) e prova que ela não ignora RLS. `cleanup` também conecta como a
 * API e roda a rotina diária: `CleanupExpiredData` (`app.cleanup_expired()`, ADR 0023) e os
 * lançamentos dos gastos recorrentes vencidos (`GenerateRecurringCharges`, ADR 0027).
 *
 * Produção (ADR 0020): `--env-from <arquivo>` (relativo à raiz do repo) lê as variáveis **só**
 * desse arquivo — nem o `.env` de dev nem o ambiente do shell entram — e aplica checagens extras
 * (TLS, migrador sem pooler, senha forte da API). Ex.: `pnpm db:migrate:prod`.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import pg from 'pg';
import { createDailyJobs, runDailyJobs } from '../../cleanup.js';
import { loadDotEnv } from '../../config/env.js';
import { createDb } from './client.js';
import { ensureAppRole, migrateDown, migrateUp, migrationStatus } from './migrator.js';
import { assertProductionUrls, type Env } from './production-guard.js';
import { verifyAppRoleIsolation } from './verify.js';

const REPO_ROOT = fileURLToPath(new URL('../../../../../', import.meta.url));

function parseArgs(argv: readonly string[]): { positional: string[]; envFile?: string } {
  const positional: string[] = [];
  let envFile: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--env-from') {
      envFile = argv[++i];
      if (!envFile) throw new Error('--env-from exige um caminho');
    } else if (arg !== undefined) {
      positional.push(arg);
    }
  }
  return envFile === undefined ? { positional } : { positional, envFile };
}

function required(env: Env, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Defina ${name} (veja .env.example)`);
  return value;
}

function loadEnv(envFile: string | undefined): Env {
  if (envFile === undefined) {
    loadDotEnv();
    return process.env;
  }
  const env = parseEnv(readFileSync(resolve(REPO_ROOT, envFile), 'utf8'));
  assertProductionUrls(env);
  return env;
}

async function withClient<T>(url: string, fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function main(): Promise<void> {
  const { positional, envFile } = parseArgs(process.argv.slice(2));
  const [command = 'migrate', arg] = positional;
  const env = loadEnv(envFile);
  const log = (m: string): void => {
    console.log(m);
  };

  if (command === 'verify') {
    const result = await withClient(required(env, 'DATABASE_URL'), verifyAppRoleIsolation);
    if (result.issues.length > 0) {
      for (const issue of result.issues) console.error(`FALHA: ${issue}`);
      throw new Error(`Isolamento NÃO garantido para o papel ${result.role}`);
    }
    console.log(
      `ok: papel ${result.role} sem SUPERUSER/BYPASSRLS, membro de financas_app, RLS ativo e ` +
        'nada visível sem escopo',
    );
    return;
  }

  if (command === 'cleanup') {
    const handle = createDb(required(env, 'DATABASE_URL'), { max: 1 });
    try {
      const report = await runDailyJobs(createDailyJobs({ db: handle.db }));
      if (report.cleanup) {
        console.log(
          report.cleanup.total > 0
            ? `${report.cleanup.total} linha(s) vencida(s) apagada(s) em ${report.cleanup.durationMs} ms`
            : 'Nada vencido para apagar',
        );
      }
      if (report.recurring) {
        console.log(
          report.recurring.generated > 0
            ? `${report.recurring.generated} lançamento(s) recorrente(s) gerado(s)`
            : 'Nenhum recorrente vencido',
        );
      }
      if (report.errors.length > 0) throw new Error(report.errors.join('; '));
    } finally {
      await handle.close();
    }
    return;
  }

  await withClient(required(env, 'DATABASE_URL_MIGRATOR'), async (client) => {
    if (command === 'migrate') {
      const done = await migrateUp(client, { log });
      console.log(done.length ? `${done.length} migração(ões) aplicada(s)` : 'Nada a aplicar');
      await ensureAppRole(client, required(env, 'DATABASE_URL'), log);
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
  });
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
