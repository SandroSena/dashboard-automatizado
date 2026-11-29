/**
 * Composição da rotina diária — usada pela função agendada da Vercel (`src/vercel-cleanup.ts` →
 * `api/cleanup.mjs`, agendamento `cleanup-expired`) e pelo `pnpm db:cleanup` (`infra/db/cli.ts`):
 * 1. limpeza de dados vencidos (ADR 0023);
 * 2. lançamentos dos gastos recorrentes que venceram (ADR 0027).
 */
import type { Clock, IdGenerator, JobLogger } from './application/ports/system.js';
import {
  CleanupExpiredData,
  type CleanupReport,
} from './application/use-cases/maintenance/cleanup-expired-data.js';
import {
  GenerateRecurringCharges,
  type RecurringChargesReport,
} from './application/use-cases/maintenance/generate-recurring-charges.js';
import type { Database } from './infra/db/client.js';
import {
  DrizzleUnitOfWork,
  resolveAccessScope,
} from './infra/repositories/drizzle-repositories.js';
import { PgExpiredDataPurger } from './infra/repositories/maintenance-repositories.js';
import { DrizzleActiveUserDirectory } from './infra/repositories/recurring-repositories.js';
import { consoleJobLogger, systemClock, uuidV7 } from './infra/system.js';

export interface CleanupDeps {
  readonly db: Database;
  readonly clock?: Clock;
  readonly log?: JobLogger;
  readonly ids?: IdGenerator;
}

export function createCleanup(deps: CleanupDeps): CleanupExpiredData {
  return new CleanupExpiredData(
    new PgExpiredDataPurger(deps.db),
    deps.clock ?? systemClock,
    deps.log ?? consoleJobLogger,
  );
}

export function createRecurringCharges(deps: CleanupDeps): GenerateRecurringCharges {
  const ids = deps.ids ?? uuidV7;
  return new GenerateRecurringCharges(
    new DrizzleActiveUserDirectory(deps.db),
    (userId) => resolveAccessScope(deps.db, userId),
    new DrizzleUnitOfWork(deps.db, ids),
    ids,
    deps.clock ?? systemClock,
    deps.log ?? consoleJobLogger,
  );
}

export interface DailyJobs {
  readonly cleanup: Pick<CleanupExpiredData, 'execute'>;
  readonly recurring: Pick<GenerateRecurringCharges, 'execute'>;
}

export interface DailyReport {
  readonly cleanup: CleanupReport | null;
  readonly recurring: RecurringChargesReport | null;
  /** Mensagens curtas das etapas que falharam (sem dados pessoais). */
  readonly errors: readonly string[];
}

export function createDailyJobs(deps: CleanupDeps): DailyJobs {
  return { cleanup: createCleanup(deps), recurring: createRecurringCharges(deps) };
}

const message = (err: unknown): string =>
  err instanceof Error ? err.message : 'erro desconhecido';

/**
 * Roda as duas etapas de forma **independente** (uma falha não impede a outra) e devolve o que
 * aconteceu; quem chama decide se a execução falhou (`errors.length > 0`).
 */
export async function runDailyJobs(jobs: DailyJobs): Promise<DailyReport> {
  const errors: string[] = [];
  let cleanup: CleanupReport | null = null;
  let recurring: RecurringChargesReport | null = null;
  try {
    cleanup = await jobs.cleanup.execute();
  } catch (err) {
    errors.push(`limpeza: ${message(err)}`);
  }
  try {
    recurring = await jobs.recurring.execute();
  } catch (err) {
    errors.push(`recorrentes: ${message(err)}`);
  }
  return { cleanup, recurring, errors };
}
