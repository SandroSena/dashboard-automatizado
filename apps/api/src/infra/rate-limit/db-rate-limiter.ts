import { sql } from 'drizzle-orm';
import type {
  RateLimitDecision,
  RateLimiter,
  RateLimitPeek,
  RateLimitRule,
} from '../../application/ports/system.js';
import type { Clock, IdGenerator } from '../../application/ports/system.js';
import type { Database } from '../db/client.js';

/**
 * Rate limit em `rate_limits` (mesma tabela e semântica do Better Auth: janela contada a
 * partir da última requisição aceita). Uma única instrução atômica (upsert) — seguro com
 * várias instâncias serverless.
 */
export class DbRateLimiter implements RateLimiter, RateLimitPeek {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async consume(key: string, rule: RateLimitRule): Promise<RateLimitDecision> {
    const now = this.clock.now().getTime();
    const windowMs = rule.windowSeconds * 1000;
    const result = await this.db.execute<{ count: number; last_request: string }>(sql`
      insert into rate_limits (id, key, count, last_request)
      values (${this.ids.next()}, ${key}, 1, ${now})
      on conflict (key) do update set
        count = case
          when ${now} - rate_limits.last_request >= ${windowMs} then 1
          when rate_limits.count >= ${rule.max} then rate_limits.count
          else rate_limits.count + 1
        end,
        last_request = case
          when ${now} - rate_limits.last_request >= ${windowMs} then ${now}
          when rate_limits.count >= ${rule.max} then rate_limits.last_request
          else ${now}
        end
      returning count, last_request
    `);
    const row = result.rows[0];
    if (!row) return { allowed: true, retryAfterSeconds: null };
    const lastRequest = Number(row.last_request);
    // Bloqueado = nada mudou (última requisição aceita continua sendo a anterior).
    if (lastRequest !== now) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((lastRequest + windowMs - now) / 1000)),
      };
    }
    return { allowed: true, retryAfterSeconds: null };
  }

  /** Já estourou a janela? (sem contar esta chamada) — para bloquear antes de validar. */
  async isBlocked(key: string, rule: RateLimitRule): Promise<RateLimitDecision> {
    const now = this.clock.now().getTime();
    const windowMs = rule.windowSeconds * 1000;
    const result = await this.db.execute<{ count: number; last_request: string }>(
      sql`select count, last_request from rate_limits where key = ${key}`,
    );
    const row = result.rows[0];
    if (!row) return { allowed: true, retryAfterSeconds: null };
    const last = Number(row.last_request);
    if (row.count >= rule.max && now - last < windowMs) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((last + windowMs - now) / 1000)),
      };
    }
    return { allowed: true, retryAfterSeconds: null };
  }
}
