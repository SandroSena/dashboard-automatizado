import { randomUUIDv7 } from 'node:crypto';
import type { ClientMetadataResourceFetch } from '@better-auth/oauth-provider';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp } from '../../src/app.js';
import type { Clock } from '../../src/application/ports/system.js';
import { SeedDefaultCategories } from '../../src/application/use-cases/seed-default-categories.js';
import type { AppConfig } from '../../src/config/env.js';
import { createDb, type DbHandle } from '../../src/infra/db/client.js';
import { DrizzleUnitOfWork } from '../../src/infra/repositories/drizzle-repositories.js';
import { uuidV7 } from '../../src/infra/system.js';
import { applySampleData } from '../../src/infra/db/seed/dev-data.js';
import { TEST_DATABASE_URL_MIGRATOR, TEST_ORIGIN, testConfig } from './test-config.js';

export const PASSWORD = 'correta-cavalo-bateria-grampo';

export interface Harness {
  readonly config: AppConfig;
  /** Conexão da API (papel sem BYPASSRLS). */
  readonly app: DbHandle;
  /** Conexão do migrador (dono; ignora RLS) — só para fixtures e limpeza. */
  readonly owner: DbHandle;
  readonly server: FastifyInstance;
  reset(): Promise<void>;
  close(): Promise<void>;
}

export function createHarness(
  overrides: Partial<Record<string, string>> = {},
  options: { clock?: Clock; fetchClientMetadata?: ClientMetadataResourceFetch } = {},
): Harness {
  const config = testConfig(overrides);
  const app = createDb(config.databaseUrl, { max: 5 });
  const owner = createDb(TEST_DATABASE_URL_MIGRATOR, { max: 2 });
  const { server } = buildApp({
    config,
    db: app.db,
    ...(options.clock ? { clock: options.clock } : {}),
    ...(options.fetchClientMetadata ? { fetchClientMetadata: options.fetchClientMetadata } : {}),
  });
  return {
    config,
    app,
    owner,
    server,
    async reset() {
      await owner.pool.query(
        'truncate table users, households, rate_limits, verifications restart identity cascade',
      );
    },
    async close() {
      await server.close();
      await app.close();
      await owner.close();
    },
  };
}

export function sessionCookie(res: LightMyRequestResponse): string {
  const cookie = res.cookies.find((c) => c.name.endsWith('session_token'));
  if (!cookie) throw new Error(`Sem cookie de sessão (status ${res.statusCode}): ${res.body}`);
  return `${cookie.name}=${cookie.value}`;
}

const jsonHeaders = (extra: Record<string, string> = {}) => ({
  'content-type': 'application/json',
  origin: TEST_ORIGIN,
  ...extra,
});

export function signUp(
  server: FastifyInstance,
  body: { email: string; name: string; password?: string; inviteToken?: string },
  headers: Record<string, string> = {},
) {
  return server.inject({
    method: 'POST',
    url: '/api/auth/sign-up/email',
    headers: jsonHeaders(headers),
    payload: { password: PASSWORD, ...body },
  });
}

export function signIn(
  server: FastifyInstance,
  body: { email: string; password?: string },
  headers: Record<string, string> = {},
) {
  return server.inject({
    method: 'POST',
    url: '/api/auth/sign-in/email',
    headers: jsonHeaders(headers),
    payload: { password: PASSWORD, ...body },
  });
}

export function signOut(server: FastifyInstance, cookie: string) {
  return server.inject({
    method: 'POST',
    url: '/api/auth/sign-out',
    headers: jsonHeaders({ cookie }),
    payload: {},
  });
}

export function getMe(server: FastifyInstance, cookie?: string) {
  return server.inject({
    method: 'GET',
    url: '/api/me',
    headers: cookie ? { cookie } : {},
  });
}

/** Cadastra e devolve `{ id, cookie }`. */
export async function registerUser(
  server: FastifyInstance,
  email: string,
  name: string,
): Promise<{ id: string; cookie: string }> {
  const res = await signUp(server, { email, name });
  if (res.statusCode !== 200) throw new Error(`cadastro falhou: ${res.statusCode} ${res.body}`);
  const { user } = res.json<{ user: { id: string } }>();
  return { id: user.id, cookie: sessionCookie(res) };
}

/**
 * Cria um casal direto no banco (fixture; o caso de uso CreateHousehold é da parte 2).
 * `members[0]` é o owner; a ordem define `joined_at`.
 */
export async function createHouseholdFixture(
  h: Harness,
  name: string,
  memberIds: readonly string[],
): Promise<string> {
  const id = randomUUIDv7();
  await h.owner.pool.query(
    'insert into households (id, name, created_by_user_id) values ($1, $2, $3)',
    [id, name, memberIds[0]],
  );
  let t = Date.parse('2026-11-01T12:00:00Z');
  for (const [i, userId] of memberIds.entries()) {
    await h.owner.pool.query(
      'insert into household_members (household_id, user_id, role, joined_at) values ($1, $2, $3, $4)',
      [id, userId, i === 0 ? 'owner' : 'member', new Date(t)],
    );
    t += 60_000;
  }
  // Categorias do casal pelo caso de uso real (papel da API, com RLS).
  const owner = memberIds[0];
  if (owner) {
    await new SeedDefaultCategories(new DrizzleUnitOfWork(h.app.db, uuidV7)).execute(
      { userId: owner, householdIds: [id] },
      { kind: 'household', householdId: id },
    );
  }
  return id;
}

/** Id de uma categoria por `system_key` num contexto (lido como dono, sem RLS). */
export async function categoryId(
  h: Harness,
  where: { ownerId: string } | { householdId: string },
  systemKey: string,
): Promise<string> {
  const [col, value] =
    'ownerId' in where ? ['owner_id', where.ownerId] : ['household_id', where.householdId];
  const { rows } = await h.owner.pool.query<{ id: string }>(
    `select id from categories where ${col} = $1 and system_key = $2`,
    [value, systemKey],
  );
  const id = rows[0]?.id;
  if (!id) throw new Error(`categoria ${systemKey} não encontrada`);
  return id;
}

export interface CallOptions {
  readonly cookie?: string;
  /** Token pessoal (`Authorization: Bearer …`). */
  readonly token?: string;
  readonly body?: unknown;
  /** Sobrescreve o Origin (padrão: a própria origem, para mutações com cookie). */
  readonly origin?: string | null;
  readonly query?: Record<string, string | number | boolean | undefined>;
}

/** Chamada HTTP de teste: JSON + Origin corretos por padrão. */
export function call(
  server: FastifyInstance,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  opts: CallOptions = {},
) {
  const headers: Record<string, string> = {};
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.origin !== null && !opts.token) headers.origin = opts.origin ?? TEST_ORIGIN;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const query = Object.fromEntries(
    Object.entries(opts.query ?? {})
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, String(v)]),
  );
  return server.inject({
    method,
    url,
    headers,
    query,
    ...(opts.body !== undefined ? { payload: JSON.stringify(opts.body) } : {}),
  });
}

export interface Person {
  readonly id: string;
  readonly cookie: string;
}

export interface World {
  readonly sandro: Person;
  readonly laura: Person;
  readonly ana: Person;
  readonly bruno: Person;
  /** Sandro + Laura (dados de exemplo de set–nov/2026). */
  readonly casa: string;
  /** Ana + Bruno (vazio). */
  readonly ape: string;
}

/** Cria o casal pela API (owner = `owner`) e põe o parceiro direto no banco (fixture). */
export async function householdViaApi(
  h: Harness,
  owner: Person,
  partnerId: string,
  name: string,
): Promise<string> {
  const res = await call(h.server, 'POST', '/api/households', {
    cookie: owner.cookie,
    body: { name },
  });
  if (res.statusCode !== 201) throw new Error(`criar casal: ${res.statusCode} ${res.body}`);
  const id = res.json<{ id: string }>().id;
  await h.owner.pool.query(
    `insert into household_members (household_id, user_id, role, joined_at)
     values ($1, $2, 'member', now())`,
    [id, partnerId],
  );
  return id;
}

/**
 * Mundo de teste: Sandro/Laura com o casal "Casa" e os dados de exemplo do seed; Ana/Bruno
 * com o casal "Apê" (sem lançamentos).
 */
export async function createWorld(h: Harness): Promise<World> {
  const sandro = await registerUser(h.server, 'sandro@exemplo.com', 'Sandro');
  const laura = await registerUser(h.server, 'laura@exemplo.com', 'Laura');
  const ana = await registerUser(h.server, 'ana@exemplo.com', 'Ana');
  const bruno = await registerUser(h.server, 'bruno@exemplo.com', 'Bruno');
  const casa = await householdViaApi(h, sandro, laura.id, 'Casa');
  const ape = await householdViaApi(h, ana, bruno.id, 'Apê');
  const client = await h.owner.pool.connect();
  try {
    await applySampleData(client, { sandro: sandro.id, laura: laura.id }, casa);
  } finally {
    client.release();
  }
  return { sandro, laura, ana, bruno, casa, ape };
}

/** Cria um token pessoal pela API (sessão) e devolve o segredo. */
export async function createToken(
  h: Harness,
  person: Person,
  scopes: ('read' | 'write')[] = ['read', 'write'],
): Promise<{ id: string; token: string }> {
  const res = await call(h.server, 'POST', '/api/tokens', {
    cookie: person.cookie,
    body: { name: 'Claude Code', scopes },
  });
  if (res.statusCode !== 201) throw new Error(`token: ${res.statusCode} ${res.body}`);
  return res.json<{ id: string; token: string }>();
}

/** Relógio fixo em 24/11/2026 12:00 (São Paulo) — "hoje" dos dados de exemplo. */
export const NOV_24_CLOCK: Clock = { now: () => new Date('2026-11-24T15:00:00Z') };
