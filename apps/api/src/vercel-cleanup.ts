/**
 * Rotina diária como Vercel Function **privada** (ADR 0023 e 0027): limpeza de dados vencidos
 * e lançamentos dos gastos recorrentes que venceram.
 *
 * Empacotado por `scripts/bundle-vercel.ts` em `dist/vercel/cleanup.mjs` e reexportado por
 * `api/cleanup.mjs`. O `vercel.json` declara o gatilho `schedule/v1beta` nessa função e o
 * agendamento `cleanup-expired` (06:00, America/Sao_Paulo) com `"function": "api/cleanup"`:
 * só o agendador da Vercel consegue invocá-la (não há rota pública nem CRON_SECRET). O
 * `handleSchedule` do `@vercel/schedules` ainda recusa (400) o que não for um disparo válido.
 * O nome do agendamento ficou o mesmo de propósito: mudar a configuração de Schedules (beta)
 * só para os recorrentes trocaria um risco de deploy por nada.
 *
 * As duas etapas são independentes: uma falha não impede a outra, e qualquer falha sobe erro no
 * fim (500 → aparece no painel de Schedules). Ambas são idempotentes, então o reenvio é seguro.
 *
 * Usa só `DATABASE_URL` (papel da API, sem BYPASSRLS): a limpeza via `app.cleanup_expired()` e
 * os recorrentes no scope de cada usuário (RLS valendo).
 */
import { attachDatabasePool } from '@vercel/functions';
import { handleSchedule } from '@vercel/schedules';
import { createDailyJobs, runDailyJobs, type DailyJobs } from './cleanup.js';
import { loadCleanupConfig } from './config/env.js';
import { createDb } from './infra/db/client.js';

export type ScheduleRequestHandler = (request: Request) => Promise<Response>;

export interface CleanupHandlerOptions {
  /** Ambiente (padrão: `process.env`). */
  readonly env?: NodeJS.ProcessEnv;
}

export function createCleanupHandler(options: CleanupHandlerOptions = {}): ScheduleRequestHandler {
  // Um pool pequeno por instância, criado no primeiro disparo e reaproveitado (Fluid compute).
  let jobs: DailyJobs | undefined;
  const init = (): DailyJobs => {
    const { databaseUrl } = loadCleanupConfig(options.env ?? process.env);
    const handle = createDb(databaseUrl, { max: 1 });
    attachDatabasePool(handle.pool);
    return createDailyJobs({ db: handle.db });
  };

  return handleSchedule(async (metadata) => {
    try {
      jobs ??= init();
      const report = await runDailyJobs(jobs);
      if (report.errors.length > 0) throw new Error(report.errors.join('; '));
    } catch (err) {
      // Mensagem curta (sem URL/segredos: a de configuração lista só nomes de variáveis). O
      // erro sobe → 500 e a execução aparece como falha no painel de Schedules.
      console.error(
        `Falha na rotina agendada (${metadata.name}):`,
        err instanceof Error ? err.message : 'erro desconhecido',
      );
      throw err;
    }
  });
}

/** Disparo do agendador: `POST` privado (protocolo de dispatch do Vercel Schedules). */
export const POST = createCleanupHandler();
