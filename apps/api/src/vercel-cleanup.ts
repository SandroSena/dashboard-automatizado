/**
 * Limpeza diária de dados vencidos como Vercel Function **privada** (ADR 0023).
 *
 * Empacotado por `scripts/bundle-vercel.ts` em `dist/vercel/cleanup.mjs` e reexportado por
 * `api/cleanup.mjs`. O `vercel.json` declara o gatilho `schedule/v1beta` nessa função e o
 * agendamento `cleanup-expired` (06:00, America/Sao_Paulo) com `"function": "api/cleanup"`:
 * só o agendador da Vercel consegue invocá-la (não há rota pública nem CRON_SECRET). O
 * `handleSchedule` do `@vercel/schedules` ainda recusa (400) o que não for um disparo válido.
 *
 * Usa só `DATABASE_URL` (papel da API, sem BYPASSRLS, com EXECUTE em `app.cleanup_expired()`).
 */
import { attachDatabasePool } from '@vercel/functions';
import { handleSchedule } from '@vercel/schedules';
import type { CleanupExpiredData } from './application/use-cases/maintenance/cleanup-expired-data.js';
import { createCleanup } from './cleanup.js';
import { loadCleanupConfig } from './config/env.js';
import { createDb } from './infra/db/client.js';

export type ScheduleRequestHandler = (request: Request) => Promise<Response>;

export interface CleanupHandlerOptions {
  /** Ambiente (padrão: `process.env`). */
  readonly env?: NodeJS.ProcessEnv;
}

export function createCleanupHandler(options: CleanupHandlerOptions = {}): ScheduleRequestHandler {
  // Um pool pequeno por instância, criado no primeiro disparo e reaproveitado (Fluid compute).
  let cleanup: CleanupExpiredData | undefined;
  const init = (): CleanupExpiredData => {
    const { databaseUrl } = loadCleanupConfig(options.env ?? process.env);
    const handle = createDb(databaseUrl, { max: 1 });
    attachDatabasePool(handle.pool);
    return createCleanup({ db: handle.db });
  };

  return handleSchedule(async (metadata) => {
    try {
      cleanup ??= init();
      await cleanup.execute();
    } catch (err) {
      // Mensagem curta (sem URL/segredos: a de configuração lista só nomes de variáveis). O
      // erro sobe → 500 e a execução aparece como falha no painel de Schedules.
      console.error(
        `Falha na limpeza agendada (${metadata.name}):`,
        err instanceof Error ? err.message : 'erro desconhecido',
      );
      throw err;
    }
  });
}

/** Disparo do agendador: `POST` privado (protocolo de dispatch do Vercel Schedules). */
export const POST = createCleanupHandler();
