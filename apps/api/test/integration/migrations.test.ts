import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  MIGRATIONS_DIR,
  migrateUp,
  migrationStatus,
  readMigrations,
} from '../../src/infra/db/migrator.js';
import { DbRateLimiter } from '../../src/infra/rate-limit/db-rate-limiter.js';
import { uuidV7 } from '../../src/infra/system.js';
import { createHarness } from '../support/harness.js';
import { TEST_DATABASE_URL_MIGRATOR } from '../support/test-config.js';

const client = new pg.Client({ connectionString: TEST_DATABASE_URL_MIGRATOR });
beforeAll(() => client.connect());
afterAll(() => client.end());

describe('migrações', () => {
  it('todas aplicadas (o setup já reverteu tudo e reaplicou: os downs funcionam)', async () => {
    const status = await migrationStatus(client);
    expect(status.length).toBeGreaterThanOrEqual(2);
    expect(status.every((m) => m.applied)).toBe(true);
  });

  it('toda migração tem down', () => {
    expect(() => readMigrations()).not.toThrow();
  });

  it('editar uma migração já aplicada é erro (nunca editar — criar nova)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'migr-'));
    try {
      cpSync(MIGRATIONS_DIR, dir, { recursive: true });
      const file = join(dir, '0001_rls.sql');
      writeFileSync(file, readFileSync(file, 'utf8') + '\n-- editado\n');
      await expect(migrateUp(client, { dir })).rejects.toThrow(/editada depois de aplicada/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('DbRateLimiter', () => {
  const h = createHarness();
  afterAll(() => h.close());

  it('bloqueia após o máximo e libera quando a janela passa', async () => {
    await h.reset();
    let now = Date.parse('2026-11-24T12:00:00Z');
    const limiter = new DbRateLimiter(h.app.db, { now: () => new Date(now) }, uuidV7);
    const rule = { windowSeconds: 60, max: 3 };
    for (let i = 0; i < 3; i++) {
      now += 1000;
      expect((await limiter.consume('k', rule)).allowed).toBe(true);
    }
    now += 1000;
    const blocked = await limiter.consume('k', rule);
    expect(blocked).toEqual({ allowed: false, retryAfterSeconds: 59 });
    now += 60_000;
    expect((await limiter.consume('k', rule)).allowed).toBe(true);
  });
});
