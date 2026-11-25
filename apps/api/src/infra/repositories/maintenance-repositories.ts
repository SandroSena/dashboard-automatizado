import { sql } from 'drizzle-orm';
import {
  CLEANUP_TABLES,
  type CleanupCounts,
  type CleanupTable,
  type ExpiredDataPurger,
} from '../../application/ports/repositories.js';
import type { Database } from '../db/client.js';

/**
 * Chama `app.cleanup_expired()` (migração 0011): SECURITY DEFINER, EXECUTE só para
 * `financas_app` — a API (sem BYPASSRLS) consegue rodar sem precisar de acesso amplo. A
 * função devolve jsonb `{ <tabela>: <linhas apagadas> }`.
 */
export class PgExpiredDataPurger implements ExpiredDataPurger {
  constructor(private readonly db: Database) {}

  async purgeExpired(): Promise<CleanupCounts> {
    const result = await this.db.execute<{ counts: unknown }>(
      sql`select app.cleanup_expired() as counts`,
    );
    return parseCleanupCounts(result.rows[0]?.counts);
  }
}

/** Valida o jsonb da função: todas as tabelas conhecidas, contagens inteiras ≥ 0. */
export function parseCleanupCounts(raw: unknown): CleanupCounts {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('app.cleanup_expired() não devolveu um objeto');
  }
  const source = raw as Record<string, unknown>;
  const counts = {} as Record<CleanupTable, number>;
  for (const table of CLEANUP_TABLES) {
    const value = Number(source[table]);
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`app.cleanup_expired(): contagem inválida para ${table}`);
    }
    counts[table] = value;
  }
  return counts;
}
