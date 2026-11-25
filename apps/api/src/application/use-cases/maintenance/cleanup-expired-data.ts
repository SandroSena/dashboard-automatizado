import {
  CLEANUP_TABLES,
  type CleanupCounts,
  type ExpiredDataPurger,
} from '../../ports/repositories.js';
import type { Clock, JobLogger } from '../../ports/system.js';

export interface CleanupReport {
  readonly counts: CleanupCounts;
  /** Soma de todas as tabelas. */
  readonly total: number;
  readonly startedAt: Date;
  readonly durationMs: number;
}

/**
 * Limpeza diária de dados vencidos (ADR 0023): agendada na Vercel (`api/cleanup`) e manual por
 * `pnpm db:cleanup`. Exceção consciente à regra "todo caso de uso recebe `AccessScope`": é uma
 * tarefa de sistema sem usuário, sem entrada do cliente e que só apaga o que venceu (sessões,
 * tokens, verificações, rate limits, clientes DCR abandonados) — nunca dados financeiros.
 * O log leva só contagens e duração.
 */
export class CleanupExpiredData {
  constructor(
    private readonly purger: ExpiredDataPurger,
    private readonly clock: Clock,
    private readonly log: JobLogger,
  ) {}

  async execute(): Promise<CleanupReport> {
    const startedAt = this.clock.now();
    const counts = await this.purger.purgeExpired();
    const durationMs = Math.max(0, this.clock.now().getTime() - startedAt.getTime());
    const total = CLEANUP_TABLES.reduce((sum, table) => sum + counts[table], 0);
    this.log.info('cleanup-expired', { ...counts, total, durationMs });
    return { counts, total, startedAt, durationMs };
  }
}
