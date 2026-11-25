/**
 * Limpeza de dados vencidos (ADR 0023), sem banco: caso de uso com porta falsa, validação do
 * jsonb da função e o handler da função agendada (`handleSchedule`).
 */
import { describe, expect, it, vi } from 'vitest';
import {
  CLEANUP_TABLES,
  type CleanupCounts,
  type ExpiredDataPurger,
} from '../../src/application/ports/repositories.js';
import { CleanupExpiredData } from '../../src/application/use-cases/maintenance/cleanup-expired-data.js';
import { loadCleanupConfig } from '../../src/config/env.js';
import { parseCleanupCounts } from '../../src/infra/repositories/maintenance-repositories.js';
import { createCleanupHandler } from '../../src/vercel-cleanup.js';
import { scheduleDispatch } from '../support/schedule.js';

const COUNTS: CleanupCounts = {
  sessions: 3,
  oauth_access_tokens: 10,
  oauth_refresh_tokens: 2,
  oauth_client_assertions: 0,
  verifications: 4,
  rate_limits: 7,
  oauth_clients: 1,
};

describe('CleanupExpiredData', () => {
  it('devolve contagens, total e duração e loga só números', async () => {
    let t = Date.parse('2026-11-25T09:00:00Z');
    const clock = {
      now: () => {
        const d = new Date(t);
        t += 120;
        return d;
      },
    };
    const purgeExpired = vi.fn(() => Promise.resolve(COUNTS));
    const purger: ExpiredDataPurger = { purgeExpired };
    const info = vi.fn();
    const report = await new CleanupExpiredData(purger, clock, { info }).execute();

    expect(purgeExpired).toHaveBeenCalledOnce();
    expect(report).toEqual({
      counts: COUNTS,
      total: 27,
      startedAt: new Date('2026-11-25T09:00:00Z'),
      durationMs: 120,
    });
    expect(info).toHaveBeenCalledExactlyOnceWith('cleanup-expired', {
      ...COUNTS,
      total: 27,
      durationMs: 120,
    });
  });

  it('erro da porta sobe sem log de sucesso', async () => {
    const purger: ExpiredDataPurger = {
      purgeExpired: () => Promise.reject(new Error('banco fora')),
    };
    const info = vi.fn();
    await expect(
      new CleanupExpiredData(purger, { now: () => new Date() }, { info }).execute(),
    ).rejects.toThrow('banco fora');
    expect(info).not.toHaveBeenCalled();
  });
});

describe('parseCleanupCounts', () => {
  it('aceita o jsonb da função e ignora chaves extras', () => {
    expect(parseCleanupCounts({ ...COUNTS, extra: 'x' })).toEqual(COUNTS);
  });

  it.each([
    [null, /não devolveu um objeto/],
    ['{}', /não devolveu um objeto/],
    [{ ...COUNTS, sessions: undefined }, /sessions/],
    [{ ...COUNTS, rate_limits: -1 }, /rate_limits/],
    [{ ...COUNTS, oauth_clients: 1.5 }, /oauth_clients/],
  ])('recusa %j', (raw, error) => {
    expect(() => parseCleanupCounts(raw)).toThrow(error);
  });

  it('cobre todas as tabelas da função', () => {
    expect(Object.keys(COUNTS).sort()).toEqual([...CLEANUP_TABLES].sort());
  });
});

describe('loadCleanupConfig', () => {
  it('exige só DATABASE_URL e não ecoa valores', () => {
    expect(loadCleanupConfig({ DATABASE_URL: 'postgres://a:b@h/db' })).toEqual({
      databaseUrl: 'postgres://a:b@h/db',
    });
    expect(() => loadCleanupConfig({ DATABASE_URL: 'segredo-invalido' })).toThrow(/DATABASE_URL/);
    try {
      loadCleanupConfig({ DATABASE_URL: 'segredo-invalido' });
    } catch (err) {
      expect((err as Error).message).not.toContain('segredo-invalido');
    }
  });
});

describe('função agendada (createCleanupHandler)', () => {
  it('requisição que não é disparo do agendador → 400, sem abrir banco', async () => {
    // Sem DATABASE_URL: se tentasse iniciar, falharia com erro (não 400).
    const handler = createCleanupHandler({ env: {} });
    const res = await handler(new Request('https://x.example/api/cleanup', { method: 'POST' }));
    expect(res.status).toBe(400);
  });

  it('disparo válido com configuração inválida → erro sobe (500) e log sem segredos', async () => {
    const errors: unknown[][] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(args);
    });
    try {
      const handler = createCleanupHandler({ env: { DATABASE_URL: 'nao-e-url-com-senha' } });
      await expect(handler(scheduleDispatch())).rejects.toThrow(/Configuração inválida/);
      expect(errors).toHaveLength(1);
      expect(String(errors[0]?.[0])).toContain('cleanup-expired');
      expect(JSON.stringify(errors)).not.toContain('nao-e-url-com-senha');
    } finally {
      spy.mockRestore();
    }
  });
});
