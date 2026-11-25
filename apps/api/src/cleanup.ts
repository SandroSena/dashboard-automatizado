/**
 * Composição da limpeza de dados vencidos (ADR 0023) — usada pela função agendada da Vercel
 * (`src/vercel-cleanup.ts` → `api/cleanup.mjs`) e pelo `pnpm db:cleanup` (`infra/db/cli.ts`).
 */
import type { Clock, JobLogger } from './application/ports/system.js';
import { CleanupExpiredData } from './application/use-cases/maintenance/cleanup-expired-data.js';
import type { Database } from './infra/db/client.js';
import { PgExpiredDataPurger } from './infra/repositories/maintenance-repositories.js';
import { consoleJobLogger, systemClock } from './infra/system.js';

export interface CleanupDeps {
  readonly db: Database;
  readonly clock?: Clock;
  readonly log?: JobLogger;
}

export function createCleanup(deps: CleanupDeps): CleanupExpiredData {
  return new CleanupExpiredData(
    new PgExpiredDataPurger(deps.db),
    deps.clock ?? systemClock,
    deps.log ?? consoleJobLogger,
  );
}
