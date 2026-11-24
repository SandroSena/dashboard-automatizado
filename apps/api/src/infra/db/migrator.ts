/**
 * Runner de migrações (ADR 0003 + skill `database`).
 *
 * - "Up": arquivos SQL gerados pelo drizzle-kit (ou `--custom`) em `migrations/`, na ordem de
 *   `migrations/meta/_journal.json`.
 * - "Down": `migrations/down/<tag>.sql`, obrigatório para toda migração.
 * - Controle em `app_migrations.applied` (fora do schema `public`, invisível para a API) com
 *   checksum: editar uma migração já aplicada é erro — corrija com uma migração nova.
 * - Cada migração roda numa transação, exceto se a 1ª linha for `-- migrate:no-transaction`
 *   (necessário p/ `create index concurrently`), quando cada statement roda isolado.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type pg from 'pg';

export const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations/', import.meta.url));
const LOCK_KEY = 7_243_917_001;
const BREAKPOINT = '--> statement-breakpoint';
const NO_TX_MARKER = '-- migrate:no-transaction';

export interface Migration {
  readonly tag: string;
  readonly up: string;
  readonly down: string;
  readonly checksum: string;
}

interface Journal {
  entries: { idx: number; tag: string }[];
}

const normalize = (s: string): string => s.replace(/\r\n/g, '\n');

export function readMigrations(dir = MIGRATIONS_DIR): Migration[] {
  const journal = JSON.parse(readFileSync(join(dir, 'meta', '_journal.json'), 'utf8')) as Journal;
  return [...journal.entries]
    .sort((a, b) => a.idx - b.idx)
    .map(({ tag }) => {
      const downPath = join(dir, 'down', `${tag}.sql`);
      if (!existsSync(downPath)) {
        throw new Error(`Migração ${tag} sem down (crie migrations/down/${tag}.sql)`);
      }
      const up = normalize(readFileSync(join(dir, `${tag}.sql`), 'utf8'));
      return {
        tag,
        up,
        down: normalize(readFileSync(downPath, 'utf8')),
        checksum: createHash('sha256').update(up).digest('hex'),
      };
    });
}

type Log = (message: string) => void;

async function ensureTable(client: pg.ClientBase): Promise<void> {
  await client.query('create schema if not exists app_migrations');
  await client.query(`create table if not exists app_migrations.applied (
    tag text primary key,
    checksum text not null,
    applied_at timestamptz not null default now()
  )`);
}

async function appliedRows(client: pg.ClientBase): Promise<{ tag: string; checksum: string }[]> {
  const { rows } = await client.query<{ tag: string; checksum: string }>(
    'select tag, checksum from app_migrations.applied order by tag',
  );
  return rows;
}

async function runSql(client: pg.ClientBase, script: string, record: () => Promise<void>) {
  if (script.trimStart().startsWith(NO_TX_MARKER)) {
    for (const statement of script.split(BREAKPOINT)) {
      if (statement.trim()) await client.query(statement);
    }
    await record();
    return;
  }
  await client.query('begin');
  try {
    await client.query(script);
    await record();
    await client.query('commit');
  } catch (err) {
    await client.query('rollback');
    throw err;
  }
}

async function withLock<T>(client: pg.ClientBase, fn: () => Promise<T>): Promise<T> {
  await client.query('select pg_advisory_lock($1)', [LOCK_KEY]);
  try {
    return await fn();
  } finally {
    await client.query('select pg_advisory_unlock($1)', [LOCK_KEY]);
  }
}

/** Aplica as migrações pendentes. Retorna as tags aplicadas. */
export async function migrateUp(
  client: pg.ClientBase,
  options: { dir?: string; log?: Log } = {},
): Promise<string[]> {
  const log = options.log ?? (() => undefined);
  const migrations = readMigrations(options.dir);
  return withLock(client, async () => {
    await ensureTable(client);
    const applied = new Map((await appliedRows(client)).map((r) => [r.tag, r.checksum]));
    const known = new Set(migrations.map((m) => m.tag));
    for (const tag of applied.keys()) {
      if (!known.has(tag)) throw new Error(`Migração aplicada ${tag} não existe mais no código`);
    }
    const done: string[] = [];
    for (const m of migrations) {
      const checksum = applied.get(m.tag);
      if (checksum !== undefined) {
        if (checksum !== m.checksum) {
          throw new Error(
            `Migração ${m.tag} foi editada depois de aplicada. Nunca edite migração aplicada — crie uma nova.`,
          );
        }
        continue;
      }
      log(`↑ ${m.tag}`);
      await runSql(client, m.up, async () => {
        await client.query('insert into app_migrations.applied (tag, checksum) values ($1, $2)', [
          m.tag,
          m.checksum,
        ]);
      });
      done.push(m.tag);
    }
    return done;
  });
}

/** Reverte as `steps` últimas migrações aplicadas (padrão 1). Retorna as tags revertidas. */
export async function migrateDown(
  client: pg.ClientBase,
  options: { dir?: string; steps?: number; log?: Log } = {},
): Promise<string[]> {
  const log = options.log ?? (() => undefined);
  const steps = options.steps ?? 1;
  const byTag = new Map(readMigrations(options.dir).map((m) => [m.tag, m]));
  return withLock(client, async () => {
    await ensureTable(client);
    const applied = (await appliedRows(client)).map((r) => r.tag).reverse();
    const done: string[] = [];
    for (const tag of applied.slice(0, steps)) {
      const m = byTag.get(tag);
      if (!m) throw new Error(`Migração ${tag} não encontrada para reverter`);
      log(`↓ ${tag}`);
      await runSql(client, m.down, async () => {
        await client.query('delete from app_migrations.applied where tag = $1', [tag]);
      });
      done.push(tag);
    }
    return done;
  });
}

export async function migrationStatus(
  client: pg.ClientBase,
  dir?: string,
): Promise<{ tag: string; applied: boolean }[]> {
  await ensureTable(client);
  const applied = new Set((await appliedRows(client)).map((r) => r.tag));
  return readMigrations(dir).map((m) => ({ tag: m.tag, applied: applied.has(m.tag) }));
}

/**
 * Garante que o papel de login da API (usuário de `appUrl`) exista, seja membro de
 * `financas_app` e **não** tenha SUPERUSER/BYPASSRLS. Em provedores gerenciados (Neon) o
 * papel pode ser criado no console; aqui só se concede a associação.
 */
export async function ensureAppRole(
  client: pg.ClientBase,
  appUrl: string,
  log: Log = () => undefined,
): Promise<void> {
  const url = new URL(appUrl);
  const user = decodeURIComponent(url.username);
  const password = decodeURIComponent(url.password);
  const { rows: me } = await client.query<{ current_user: string }>('select current_user');
  if (!user || user === me[0]?.current_user) {
    throw new Error(
      'DATABASE_URL deve usar um papel diferente do migrador (sem BYPASSRLS) — ADR 0006',
    );
  }
  const { rows } = await client.query<{ rolsuper: boolean; rolbypassrls: boolean }>(
    'select rolsuper, rolbypassrls from pg_roles where rolname = $1',
    [user],
  );
  const role = rows[0];
  if (!role) {
    if (!password) throw new Error(`Papel ${user} não existe e DATABASE_URL não tem senha`);
    const { rows: stmt } = await client.query<{ sql: string }>(
      `select format('create role %I login password %L nosuperuser nobypassrls nocreatedb nocreaterole inherit', $1::text, $2::text) as sql`,
      [user, password],
    );
    await client.query(stmt[0]?.sql ?? '');
    log(`papel ${user} criado`);
  } else if (role.rolsuper || role.rolbypassrls) {
    throw new Error(`Papel ${user} tem SUPERUSER/BYPASSRLS — a API não pode usá-lo (ADR 0006)`);
  } else {
    // Neon: papéis criados pelo console/API entram em `neon_superuser` (BYPASSRLS). O papel da
    // API precisa ser criado por SQL (este runner faz isso) — ADR 0020.
    const { rows: privileged } = await client.query<{ rolname: string }>(
      `select r.rolname from pg_roles r
        where (r.rolsuper or r.rolbypassrls) and r.rolname <> $1
          and pg_has_role($1, r.oid, 'member')`,
      [user],
    );
    if (privileged.length > 0) {
      throw new Error(
        `Papel ${user} é membro de ${privileged.map((r) => r.rolname).join(', ')} ` +
          '(SUPERUSER/BYPASSRLS) — crie o papel da API por SQL, não pelo console (ADR 0020)',
      );
    }
  }
  const { rows: grant } = await client.query<{ sql: string }>(
    `select format('grant financas_app to %I', $1::text) as sql`,
    [user],
  );
  await client.query(grant[0]?.sql ?? '');
}
