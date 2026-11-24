/**
 * `db:verify` / `db:verify:prod` (ADR 0020): a prova, com o papel da API, de que o RLS vale.
 */
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ensureAppRole } from '../../src/infra/db/migrator.js';
import { verifyAppRoleIsolation } from '../../src/infra/db/verify.js';
import { createHarness, registerUser } from '../support/harness.js';
import { TEST_DATABASE_URL, TEST_DATABASE_URL_MIGRATOR } from '../support/test-config.js';

const h = createHarness();
afterAll(() => h.close());

async function withClient<T>(url: string, fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

describe('verifyAppRoleIsolation', () => {
  beforeAll(async () => {
    // Com dados de dois usuários no banco, o papel da API sem escopo ainda não vê nada.
    await h.reset();
    await registerUser(h.server, 'sandro@exemplo.com', 'Sandro');
    await registerUser(h.server, 'laura@exemplo.com', 'Laura');
  });

  it('papel da API: sem SUPERUSER/BYPASSRLS, membro de financas_app e nada visível sem escopo', async () => {
    const result = await withClient(TEST_DATABASE_URL, verifyAppRoleIsolation);
    expect(result.issues).toEqual([]);
    expect(result.role).toBe('financas_api');
  });

  it('papel dono/superusuário é reprovado', async () => {
    const result = await withClient(TEST_DATABASE_URL_MIGRATOR, verifyAppRoleIsolation);
    expect(result.issues.join('\n')).toMatch(/SUPERUSER/);
  });
});

describe('ensureAppRole', () => {
  it('recusa papel da API membro de um papel com BYPASSRLS (ex.: neon_superuser)', async () => {
    await withClient(TEST_DATABASE_URL_MIGRATOR, async (client) => {
      await client.query('drop role if exists verify_bad_api');
      await client.query('drop role if exists verify_fake_superuser');
      await client.query('create role verify_fake_superuser nologin bypassrls');
      await client.query("create role verify_bad_api login password 'x'");
      await client.query('grant verify_fake_superuser to verify_bad_api');
      try {
        await expect(
          ensureAppRole(client, 'postgres://verify_bad_api:x@localhost:5433/finance_test'),
        ).rejects.toThrow(/membro de verify_fake_superuser/);
      } finally {
        await client.query('drop role verify_bad_api');
        await client.query('drop role verify_fake_superuser');
      }
    });
  });
});
