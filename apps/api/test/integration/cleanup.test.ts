/**
 * Limpeza de dados vencidos (`app.cleanup_expired()`, migração 0011 — ADR 0023), contra o
 * Postgres de teste:
 * - só o vencido some; o válido, o de outro usuário e tudo que é financeiro ficam;
 * - o papel da API (sem BYPASSRLS) executa a função; PUBLIC não; ela devolve só contagens;
 * - a migração 0011 desce e sobe de novo.
 */
import { randomUUIDv7 } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CLEANUP_TABLES } from '../../src/application/ports/repositories.js';
import { createCleanup } from '../../src/cleanup.js';
import {
  migrateDown,
  migrateUp,
  migrationStatus,
  readMigrations,
} from '../../src/infra/db/migrator.js';
import { createHarness, createWorld, getMe, type World } from '../support/harness.js';
import { TEST_DATABASE_URL_MIGRATOR } from '../support/test-config.js';

const h = createHarness();
afterAll(() => h.close());

const q = (text: string, values: unknown[] = []) => h.owner.pool.query(text, values);

async function count(table: string, where = 'true', values: unknown[] = []): Promise<number> {
  const { rows } = await q(`select count(*)::int as n from ${table} where ${where}`, values);
  return (rows[0] as { n: number }).n;
}

async function exists(table: string, id: string): Promise<boolean> {
  return (await count(table, 'id = $1', [id])) === 1;
}

const FINANCIAL_TABLES = [
  'users',
  'households',
  'household_members',
  'household_invites',
  'categories',
  'budgets',
  'transactions',
  'settlements',
  'dashboard_layouts',
  'personal_access_tokens',
  'accounts',
] as const;

async function snapshotFinancial(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of FINANCIAL_TABLES) out[t] = await count(t);
  return out;
}

/** Ids das linhas de fixture (o que deve sumir e o que deve ficar). */
interface Fixtures {
  gone: Record<string, string[]>;
  kept: Record<string, string[]>;
}

async function insertClient(
  clientId: string,
  opts: { ageDays: number; discovery?: string | null; userId?: string | null },
): Promise<void> {
  await q(
    `insert into oauth_clients (id, client_id, client_discovery_id, user_id, redirect_uris, created_at)
     values ($1, $2, $3, $4, array['https://claude.ai/api/mcp/auth_callback'],
             now() - make_interval(days => $5))`,
    [randomUUIDv7(), clientId, opts.discovery ?? null, opts.userId ?? null, opts.ageDays],
  );
}

async function insertRefresh(
  clientId: string,
  userId: string,
  opts: { expiresIn: string; revoked?: boolean; replayUntil?: string },
): Promise<string> {
  const id = randomUUIDv7();
  await q(
    `insert into oauth_refresh_tokens
       (id, token, client_id, user_id, expires_at, revoked, rotated_at, rotation_replay_expires_at, scopes)
     values ($1, $2, $3, $4, now() + $5::interval,
             case when $6 then now() - interval '1 day' end,
             case when $7::interval is not null then now() - interval '1 day' end,
             now() + $7::interval, array['mcp:read','offline_access'])`,
    [
      id,
      `rt-${id}`,
      clientId,
      userId,
      opts.expiresIn,
      opts.revoked ?? false,
      opts.replayUntil ?? null,
    ],
  );
  return id;
}

async function insertAccess(
  clientId: string,
  userId: string,
  opts: { createdAgo: string; expiresIn: string; refreshId?: string },
): Promise<string> {
  const id = randomUUIDv7();
  await q(
    `insert into oauth_access_tokens (id, token, client_id, user_id, refresh_id, created_at, expires_at, scopes)
     values ($1, $2, $3, $4, $5, now() - $6::interval, now() + $7::interval, array['mcp:read'])`,
    [id, `at-${id}`, clientId, userId, opts.refreshId ?? null, opts.createdAgo, opts.expiresIn],
  );
  return id;
}

async function insertSession(userId: string, expiresIn: string): Promise<string> {
  const id = randomUUIDv7();
  await q(
    `insert into sessions (id, user_id, token, expires_at) values ($1, $2, $3, now() + $4::interval)`,
    [id, userId, `st-${id}`, expiresIn],
  );
  return id;
}

async function seedFixtures(world: World): Promise<Fixtures> {
  const { sandro, laura } = world;
  const gone: Record<string, string[]> = {};
  const kept: Record<string, string[]> = {};
  const add = (bucket: Record<string, string[]>, table: string, id: string) => {
    (bucket[table] ??= []).push(id);
  };

  // Sessões: vencida há 2 h (some); vencida há 30 min (fica — folga de 1 h); válida (fica).
  add(gone, 'sessions', await insertSession(sandro.id, '-2 hours'));
  add(kept, 'sessions', await insertSession(laura.id, '-30 minutes'));
  add(kept, 'sessions', await insertSession(laura.id, '3 days'));

  // Clientes OAuth.
  await insertClient('dcr-abandonado', { ageDays: 40 }); // some
  await insertClient('dcr-novo', { ageDays: 5 }); // fica (< 30 dias)
  await insertClient('dcr-com-consentimento', { ageDays: 40 }); // fica
  await insertClient('dcr-com-refresh-valido', { ageDays: 40 }); // fica
  await insertClient('dcr-com-revogado-valido', { ageDays: 40 }); // fica (revogado não vencido)
  await insertClient('https://claude.ai/oauth/claude-code-client-metadata', {
    ageDays: 400,
    discovery: 'cimd',
  }); // fica (CIMD nunca)
  await insertClient('dcr-com-dono', { ageDays: 40, userId: sandro.id }); // fica (tem dono)
  await q(
    `insert into oauth_consents (id, client_id, user_id, scopes) values ($1, 'dcr-com-consentimento', $2, array['mcp:read'])`,
    [randomUUIDv7(), laura.id],
  );
  add(
    kept,
    'oauth_refresh_tokens',
    await insertRefresh('dcr-com-refresh-valido', laura.id, { expiresIn: '10 days' }),
  );
  add(
    kept,
    'oauth_refresh_tokens',
    await insertRefresh('dcr-com-revogado-valido', laura.id, {
      expiresIn: '10 days',
      revoked: true,
    }),
  );

  // Conexão do Sandro no CIMD: 3 access tokens vencidos → os 2 mais antigos somem, o mais
  // recente fica ("último uso"); 1 válido fica.
  const cimd = 'https://claude.ai/oauth/claude-code-client-metadata';
  const rtGone = await insertRefresh(cimd, sandro.id, { expiresIn: '-1 day' });
  add(gone, 'oauth_refresh_tokens', rtGone);
  add(
    gone,
    'oauth_access_tokens',
    await insertAccess(cimd, sandro.id, {
      createdAgo: '3 days',
      expiresIn: '-3 days',
      refreshId: rtGone,
    }),
  );
  add(
    gone,
    'oauth_access_tokens',
    await insertAccess(cimd, sandro.id, { createdAgo: '2 days', expiresIn: '-2 days' }),
  );
  const rtKeptByLatest = await insertRefresh(cimd, sandro.id, { expiresIn: '-1 hour' });
  add(kept, 'oauth_refresh_tokens', rtKeptByLatest); // vencido, mas o access retido aponta para ele
  add(
    kept,
    'oauth_access_tokens',
    await insertAccess(cimd, sandro.id, {
      createdAgo: '1 day',
      expiresIn: '-1 day',
      refreshId: rtKeptByLatest,
    }),
  );
  // Rotacionado, vencido, mas ainda na janela de replay (fica).
  add(
    kept,
    'oauth_refresh_tokens',
    await insertRefresh(cimd, sandro.id, { expiresIn: '-1 minute', replayUntil: '5 seconds' }),
  );
  // Revogado e vencido (some).
  add(
    gone,
    'oauth_refresh_tokens',
    await insertRefresh(cimd, sandro.id, { expiresIn: '-5 days', revoked: true }),
  );

  // Laura no mesmo cliente: o único access token dela (vencido) é o mais recente do par → fica.
  add(
    kept,
    'oauth_access_tokens',
    await insertAccess(cimd, laura.id, { createdAgo: '5 days', expiresIn: '-5 days' }),
  );
  // Access token válido (outro cliente) fica.
  add(
    kept,
    'oauth_access_tokens',
    await insertAccess('dcr-com-refresh-valido', laura.id, {
      createdAgo: '1 minute',
      expiresIn: '14 minutes',
    }),
  );

  // Asserções, verificações, rate limits.
  await q(
    `insert into oauth_client_assertions (id, expires_at) values ('jti-vencido', now() - interval '1 minute'), ('jti-valido', now() + interval '5 minutes')`,
  );
  for (const [bucket, expires] of [
    [gone, '-1 minute'],
    [kept, '10 minutes'],
  ] as const) {
    const id = randomUUIDv7();
    await q(
      `insert into verifications (id, identifier, value, expires_at) values ($1, $2, 'x', now() + $3::interval)`,
      [id, `oauth-request:${id}`, expires],
    );
    add(bucket, 'verifications', id);
  }
  const dayMs = 86_400_000;
  for (const [bucket, ago] of [
    [gone, 2 * dayMs],
    [kept, 60_000],
  ] as const) {
    const id = randomUUIDv7();
    await q(`insert into rate_limits (id, key, count, last_request) values ($1, $2, 1, $3)`, [
      id,
      `k-${id}`,
      Date.now() - ago,
    ]);
    add(bucket, 'rate_limits', id);
  }

  // Tokens pessoais vencido e revogado: fora da limpeza (ficam).
  await q(
    `update personal_access_tokens set revoked_at = now() - interval '90 days' where user_id = $1`,
    [sandro.id],
  );
  return { gone, kept };
}

describe('app.cleanup_expired()', () => {
  let world: World;
  let fixtures: Fixtures;

  beforeEach(async () => {
    await h.reset();
    await q('delete from oauth_client_assertions');
    world = await createWorld(h);
    // Um token pessoal real (revogado pela fixture) para provar que PATs não são tocados.
    await q(
      `insert into personal_access_tokens (id, user_id, name, token_prefix, token_hash, scopes, expires_at)
       values ($1, $2, 'Antigo', 'AbCd1234', $3, array['read'], now() - interval '90 days')`,
      [randomUUIDv7(), world.sandro.id, 'a'.repeat(64)],
    );
    fixtures = await seedFixtures(world);
  });

  it('apaga só o vencido, devolve as contagens e mantém dados financeiros e válidos', async () => {
    const before = await snapshotFinancial();
    const logged: Record<string, number | string>[] = [];
    const report = await createCleanup({
      db: h.app.db, // papel da API (sem BYPASSRLS)
      log: {
        info: (_m, data) => {
          logged.push(data);
        },
      },
    }).execute();

    // createWorld cria 4 sessões válidas (cadastro); só a vencida da fixture some.
    expect(report.counts).toEqual({
      sessions: 1,
      oauth_access_tokens: 2,
      oauth_refresh_tokens: 2,
      oauth_client_assertions: 1,
      verifications: 1,
      rate_limits: 1,
      oauth_clients: 1,
    });
    expect(report.total).toBe(9);

    for (const [table, ids] of Object.entries(fixtures.gone)) {
      for (const id of ids) expect(await exists(table, id), `${table} ${id} some`).toBe(false);
    }
    for (const [table, ids] of Object.entries(fixtures.kept)) {
      for (const id of ids) expect(await exists(table, id), `${table} ${id} fica`).toBe(true);
    }
    expect(await count('oauth_client_assertions', "id = 'jti-valido'")).toBe(1);
    expect(await count('oauth_clients', "client_id = 'dcr-abandonado'")).toBe(0);
    for (const c of [
      'dcr-novo',
      'dcr-com-consentimento',
      'dcr-com-refresh-valido',
      'dcr-com-revogado-valido',
      'dcr-com-dono',
      'https://claude.ai/oauth/claude-code-client-metadata',
    ]) {
      expect(await count('oauth_clients', 'client_id = $1', [c]), c).toBe(1);
    }
    expect(await count('oauth_consents')).toBe(1);

    // Nada financeiro (nem usuários, casais, PATs vencidos/revogados) foi tocado.
    expect(await snapshotFinancial()).toEqual(before);
    expect(before.transactions).toBeGreaterThan(0);

    // Sessões válidas continuam valendo (cada um ainda vê só o próprio perfil).
    for (const person of [world.sandro, world.laura, world.ana, world.bruno]) {
      const me = await getMe(h.server, person.cookie);
      expect(me.statusCode).toBe(200);
      expect(me.json<{ id: string }>().id).toBe(person.id);
    }

    // Log: só contagens/duração (números), nenhum id, e-mail ou token.
    expect(logged).toHaveLength(1);
    expect(Object.keys(logged[0] ?? {}).sort()).toEqual(
      [...CLEANUP_TABLES, 'total', 'durationMs'].sort(),
    );
    expect(Object.values(logged[0] ?? {}).every((v) => typeof v === 'number')).toBe(true);

    // Idempotente: a segunda execução não acha mais nada.
    const again = await createCleanup({ db: h.app.db, log: { info: () => undefined } }).execute();
    expect(again.total).toBe(0);
  });

  it('a resposta da função para a API é só um objeto de contagens', async () => {
    const { rows } = await h.app.pool.query<{ counts: Record<string, unknown> }>(
      'select app.cleanup_expired() as counts',
    );
    const counts = rows[0]?.counts ?? {};
    expect(Object.keys(counts).sort()).toEqual([...CLEANUP_TABLES].sort());
    expect(Object.values(counts).every((v) => Number.isInteger(v))).toBe(true);
  });

  it('a API continua sem enxergar dados de outros por causa da função (RLS intacto)', async () => {
    await createCleanup({ db: h.app.db, log: { info: () => undefined } }).execute();
    // Sem app.user_id na transação a API não vê nada financeiro.
    for (const t of ['transactions', 'categories', 'personal_access_tokens', 'households']) {
      const { rows } = await h.app.pool.query<{ n: number }>(`select count(*)::int as n from ${t}`);
      expect(rows[0]?.n, t).toBe(0);
    }
  });
});

describe('permissões de app.cleanup_expired()', () => {
  it('SECURITY DEFINER, search_path fixo, dono = migrador e EXECUTE só para financas_app', async () => {
    const { rows } = await q(
      `select p.prosecdef, p.proconfig, pg_get_userbyid(p.proowner) as owner,
              coalesce(p.proacl::text, '') as acl,
              has_function_privilege('financas_api', p.oid, 'EXECUTE') as api_can
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'app' and p.proname = 'cleanup_expired'`,
    );
    const fn = rows[0] as {
      prosecdef: boolean;
      proconfig: string[];
      owner: string;
      acl: string;
      api_can: boolean;
    };
    expect(fn.prosecdef).toBe(true);
    expect(fn.proconfig).toContain('search_path=pg_catalog, public');
    expect(fn.owner).toBe(new URL(TEST_DATABASE_URL_MIGRATOR).username);
    expect(fn.api_can).toBe(true);
    // Sem entrada para PUBLIC (`=X/…`) na ACL; só financas_app e o dono.
    expect(fn.acl).not.toMatch(/[{,]=X/);
    expect(fn.acl).toContain('financas_app=X/');
  });

  it('papel sem financas_app não executa', async () => {
    const role = `cleanup_probe_${String(Date.now())}`;
    await q(`create role ${role} nologin`);
    try {
      const { rows } = await q(
        `select has_function_privilege($1, 'app.cleanup_expired()', 'EXECUTE') as can`,
        [role],
      );
      expect((rows[0] as { can: boolean }).can).toBe(false);
    } finally {
      await q(`drop role ${role}`);
    }
  });
});

describe('migração 0011 (up/down)', () => {
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL_MIGRATOR });
  beforeAll(() => client.connect());
  afterAll(async () => {
    // Garante o banco migrado para os próximos arquivos, mesmo se algo falhar.
    await migrateUp(client);
    await client.end();
  });

  const fnExists = async () =>
    (
      await client.query(
        "select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.proname = 'cleanup_expired'",
      )
    ).rowCount === 1;
  const indexExists = async () =>
    (
      await client.query(
        "select 1 from pg_indexes where indexname = 'verifications_expires_at_idx'",
      )
    ).rowCount === 1;

  /** Migrações posteriores à 0011 (ex.: 0012): descem antes e sobem depois, junto com ela. */
  const M0011 = '0011_cleanup_expired';
  const LATER = readMigrations()
    .map((m) => m.tag)
    .filter((tag) => tag > M0011);

  it('down remove função e índice; up recria', async () => {
    const status = await migrationStatus(client);
    expect(status.find((m) => m.tag === M0011)).toEqual({ tag: M0011, applied: true });
    expect(await migrateDown(client, { steps: LATER.length + 1 })).toEqual([
      ...[...LATER].reverse(),
      M0011,
    ]);
    expect(await fnExists()).toBe(false);
    expect(await indexExists()).toBe(false);
    expect(await migrateUp(client)).toEqual([M0011, ...LATER]);
    expect(await fnExists()).toBe(true);
    expect(await indexExists()).toBe(true);
  });
});
