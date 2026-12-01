/**
 * Foto de perfil (migração 0015) contra o Postgres real (papel da API sem BYPASSRLS, RLS forçado
 * em `user_avatars`): dono vê; parceiro ativo vê; estranho e ex-membro (nos dois sentidos) → 404
 * igual ao de "não existe"; `avatarUrl` no /me e na lista de membros (ex-membro → null); tipo
 * pelos magic bytes (SVG/texto → 422), tamanho (> 100 KB → 422; corpo > 256 KB → 413); trocar e
 * remover só com sessão (token → 403); DELETE idempotente; cache pela versão; excluir conta
 * apaga a foto; RLS direto pelo papel da API.
 */
import {
  avatarResponseSchema,
  householdMembersResponseSchema,
  meResponseSchema,
} from '@repo/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { userAvatars } from '../../src/infra/db/schema/index.js';
import { withScope } from '../../src/infra/db/scope.js';
import {
  call,
  createHarness,
  createToken,
  createWorld,
  type Person,
  type World,
} from '../support/harness.js';

const h = createHarness();
let w: World;

beforeEach(async () => {
  await h.reset();
  w = await createWorld(h);
});
afterAll(() => h.close());

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([4, 0, 0, 0]),
  Buffer.from('WEBPVP8 '),
]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');

async function ok(res: { statusCode: number; body: string }, status = 200): Promise<void> {
  expect([res.statusCode, res.statusCode === status ? '' : res.body]).toEqual([status, '']);
  await Promise.resolve();
}

const put = (person: Person, bytes: Buffer, token?: string) =>
  call(h.server, 'PUT', '/api/me/avatar', {
    ...(token ? { token } : { cookie: person.cookie }),
    body: { image: bytes.toString('base64') },
  });

async function upload(person: Person, bytes: Buffer = PNG): Promise<string> {
  const res = await put(person, bytes);
  await ok(res);
  return avatarResponseSchema.parse(res.json()).avatarUrl;
}

const fetchAvatar = (url: string, viewer: Person, token?: string) =>
  call(h.server, 'GET', url, token ? { token } : { cookie: viewer.cookie });

const pathOf = (userId: string) => `/api/users/${userId}/avatar`;

async function me(person: Person) {
  const res = await call(h.server, 'GET', '/api/me', { cookie: person.cookie });
  await ok(res);
  return meResponseSchema.parse(res.json());
}

async function members(person: Person, householdId: string) {
  const res = await call(h.server, 'GET', `/api/households/${householdId}/members`, {
    cookie: person.cookie,
  });
  await ok(res);
  return householdMembersResponseSchema.parse(res.json()).members;
}

async function expectNotFound(res: {
  statusCode: number;
  headers: Record<string, unknown>;
  json: () => unknown;
}) {
  expect(res.statusCode).toBe(404);
  expect(res.headers['content-type']).toContain('application/problem+json');
  expect(res.json()).toMatchObject({ code: 'not_found' });
  await Promise.resolve();
}

describe('PUT/GET /api/me/avatar e /api/users/:id/avatar', () => {
  it('dono envia e vê os bytes com os headers de segurança; /me traz a URL', async () => {
    const url = await upload(w.ana);
    expect(url).toMatch(new RegExp(`^${pathOf(w.ana.id)}\\?v=\\d+$`));
    expect((await me(w.ana)).avatarUrl).toBe(url);

    const res = await fetchAvatar(url, w.ana);
    await ok(res);
    expect(res.rawPayload.equals(PNG)).toBe(true);
    expect(res.headers).toMatchObject({
      'content-type': 'image/png',
      'x-content-type-options': 'nosniff',
      'content-disposition': 'inline',
      'content-security-policy': "default-src 'none'; sandbox",
      'cache-control': 'private, max-age=31536000, immutable',
    });
  });

  it('cache: sem v ou com v antigo → no-cache; trocar muda a versão e o tipo', async () => {
    const first = await upload(w.ana, PNG);
    const second = await upload(w.ana, JPEG);
    expect(second).not.toBe(first);
    const stale = await fetchAvatar(first, w.ana);
    await ok(stale);
    expect(stale.headers['cache-control']).toBe('private, no-cache');
    expect(stale.headers['content-type']).toBe('image/jpeg');
    const bare = await fetchAvatar(pathOf(w.ana.id), w.ana);
    expect(bare.headers['cache-control']).toBe('private, no-cache');
    expect(bare.rawPayload.equals(JPEG)).toBe(true);
    const fresh = await fetchAvatar(second, w.ana);
    expect(fresh.headers['cache-control']).toBe('private, max-age=31536000, immutable');
    const { rows } = await h.owner.pool.query('select 1 from user_avatars where user_id = $1', [
      w.ana.id,
    ]);
    expect(rows).toHaveLength(1);
  });

  it('WebP aceito; o tipo gravado vem dos bytes', async () => {
    const url = await upload(w.ana, WEBP);
    const res = await fetchAvatar(url, w.ana);
    expect(res.headers['content-type']).toBe('image/webp');
  });

  it('parceiro ativo vê a foto (GET, /me e lista de membros)', async () => {
    const url = await upload(w.ana);
    const res = await fetchAvatar(url, w.bruno);
    await ok(res);
    expect(res.rawPayload.equals(PNG)).toBe(true);

    const fromMe = (await me(w.bruno)).households[0]?.members ?? [];
    expect(fromMe.find((m) => m.userId === w.ana.id)?.avatarUrl).toBe(url);
    expect(fromMe.find((m) => m.userId === w.bruno.id)?.avatarUrl).toBeNull();
    const list = await members(w.bruno, w.ape);
    expect(list.find((m) => m.userId === w.ana.id)?.avatarUrl).toBe(url);
  });

  it('estranho (outro casal) → 404 igual ao de quem não tem foto; id inválido → 400', async () => {
    const url = await upload(w.ana);
    const asStranger = await fetchAvatar(url, w.sandro);
    await expectNotFound(asStranger);
    const noPhoto = await fetchAvatar(pathOf(w.bruno.id), w.ana); // parceiro sem foto
    await expectNotFound(noPhoto);
    const unknown = await fetchAvatar(pathOf(randomUUID()), w.ana);
    await expectNotFound(unknown);
    // Mesmo corpo (a não ser pela instância): não revela se existe.
    const strip = (r: { json: () => unknown }) => ({ ...(r.json() as object), instance: '' });
    expect(strip(asStranger)).toEqual(strip(unknown));
    // Sandro também não vê a URL em lugar nenhum.
    const sandroMe = await me(w.sandro);
    expect(JSON.stringify(sandroMe)).not.toContain(w.ana.id);

    expect((await fetchAvatar('/api/users/nao-e-uuid/avatar', w.ana)).statusCode).toBe(400);
  });

  it('ex-membro: depois de sair, não vê nem é visto (404) e aparece com avatarUrl null', async () => {
    const anaUrl = await upload(w.ana);
    const brunoUrl = await upload(w.bruno, JPEG);
    await ok(
      await call(h.server, 'POST', `/api/households/${w.ape}/leave`, {
        cookie: w.ana.cookie,
        body: {},
      }),
    );
    await expectNotFound(await fetchAvatar(anaUrl, w.bruno));
    await expectNotFound(await fetchAvatar(brunoUrl, w.ana));
    // Cada um continua vendo a própria.
    await ok(await fetchAvatar(anaUrl, w.ana));
    await ok(await fetchAvatar(brunoUrl, w.bruno));

    const list = await members(w.bruno, w.ape);
    expect(list.find((m) => m.userId === w.ana.id)).toMatchObject({
      former: true,
      avatarUrl: null,
    });
    expect(list.find((m) => m.userId === w.bruno.id)?.avatarUrl).toBe(brunoUrl);
    const brunoMe = await me(w.bruno);
    expect(brunoMe.households[0]?.members.find((m) => m.userId === w.ana.id)?.avatarUrl).toBeNull();
    expect((await me(w.ana)).households).toEqual([]);
    expect((await me(w.ana)).avatarUrl).toBe(anaUrl);
  });

  it('tipo pelos bytes: SVG, texto e GIF → 422; base64 inválido → 400; nada gravado', async () => {
    for (const bytes of [
      SVG,
      Buffer.from('não sou um png de verdade'),
      Buffer.from('GIF89a....'),
    ]) {
      const res = await put(w.ana, bytes);
      expect(res.statusCode).toBe(422);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expect(res.json()).toMatchObject({
        code: 'validation_failed',
        errors: [{ path: 'image' }],
      });
    }
    const bad = await call(h.server, 'PUT', '/api/me/avatar', {
      cookie: w.ana.cookie,
      body: { image: '***não é base64***' },
    });
    expect(bad.statusCode).toBe(400);
    const { rows } = await h.owner.pool.query('select 1 from user_avatars');
    expect(rows).toHaveLength(0);
  });

  it('tamanho: 100 KB passa; 100 KB + 1 → 422; corpo acima de 256 KB → 413', async () => {
    const max = Buffer.alloc(102_400);
    PNG.copy(max);
    await ok(await put(w.ana, max));
    const over = Buffer.alloc(102_401);
    PNG.copy(over);
    const res = await put(w.ana, over);
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: 'validation_failed' });
    const huge = Buffer.alloc(200 * 1024);
    PNG.copy(huge);
    const tooLarge = await put(w.ana, huge);
    expect(tooLarge.statusCode).toBe(413);
    expect(tooLarge.json()).toMatchObject({ code: 'payload_too_large' });
  });

  it('trocar/remover só com sessão: token (até write) → 403; GET com token read funciona', async () => {
    const url = await upload(w.ana);
    const { token: write } = await createToken(h, w.ana, ['read', 'write']);
    const viaToken = await put(w.ana, JPEG, write);
    expect(viaToken.statusCode).toBe(403);
    expect(viaToken.json()).toMatchObject({ code: 'session_required' });
    const del = await call(h.server, 'DELETE', '/api/me/avatar', { token: write });
    expect(del.statusCode).toBe(403);

    const { token: read } = await createToken(h, w.bruno, ['read']);
    const res = await fetchAvatar(url, w.bruno, read);
    await ok(res);
    expect(res.rawPayload.equals(PNG)).toBe(true);
    const { token: strangerRead } = await createToken(h, w.sandro, ['read']);
    await expectNotFound(await fetchAvatar(url, w.sandro, strangerRead));
  });

  it('sem sessão → 401; Origin de fora → 403', async () => {
    const url = await upload(w.ana);
    expect((await call(h.server, 'GET', url)).statusCode).toBe(401);
    const res = await call(h.server, 'PUT', '/api/me/avatar', {
      cookie: w.ana.cookie,
      origin: 'https://malicioso.example',
      body: { image: JPEG.toString('base64') },
    });
    expect(res.statusCode).toBe(403);
    const del = await call(h.server, 'DELETE', '/api/me/avatar', {
      cookie: w.ana.cookie,
      origin: 'https://malicioso.example',
    });
    expect(del.statusCode).toBe(403);
  });

  it('DELETE é idempotente e a foto some do /me e da lista do parceiro', async () => {
    const url = await upload(w.ana);
    for (let i = 0; i < 2; i++) {
      await ok(await call(h.server, 'DELETE', '/api/me/avatar', { cookie: w.ana.cookie }), 204);
    }
    expect((await me(w.ana)).avatarUrl).toBeNull();
    await expectNotFound(await fetchAvatar(url, w.ana));
    const list = await members(w.bruno, w.ape);
    expect(list.every((m) => m.avatarUrl === null)).toBe(true);
  });

  it('excluir conta apaga a foto', async () => {
    await upload(w.ana);
    await ok(
      await call(h.server, 'POST', `/api/households/${w.ape}/leave`, {
        cookie: w.ana.cookie,
        body: {},
      }),
    );
    await ok(
      await call(h.server, 'DELETE', '/api/me', {
        cookie: w.ana.cookie,
        body: { confirmEmail: 'ana@exemplo.com' },
      }),
      204,
    );
    const { rows } = await h.owner.pool.query('select 1 from user_avatars where user_id = $1', [
      w.ana.id,
    ]);
    expect(rows).toHaveLength(0);
  });
});

describe('RLS em user_avatars (papel da API)', () => {
  it('estranho não lê, não altera e não cria em nome alheio; sem app.user_id nada', async () => {
    await upload(w.ana);
    const asSandro = await withScope(h.app.db, w.sandro.id, (tx) => tx.select().from(userAvatars));
    expect(asSandro).toHaveLength(0);
    const asBruno = await withScope(h.app.db, w.bruno.id, (tx) =>
      tx.select({ userId: userAvatars.userId }).from(userAvatars),
    );
    expect(asBruno).toEqual([{ userId: w.ana.id }]);
    // Nem o parceiro ativo altera ou apaga a foto do outro.
    const updated = await withScope(h.app.db, w.bruno.id, (tx) =>
      tx.update(userAvatars).set({ mimeType: 'image/jpeg' }).returning(),
    );
    expect(updated).toHaveLength(0);
    const deleted = await withScope(h.app.db, w.bruno.id, (tx) =>
      tx.delete(userAvatars).returning(),
    );
    expect(deleted).toHaveLength(0);
    await expect(
      withScope(h.app.db, w.sandro.id, (tx) =>
        tx.insert(userAvatars).values({ userId: w.laura.id, content: PNG, mimeType: 'image/png' }),
      ),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
    const raw = await h.app.pool.query('select * from user_avatars');
    expect(raw.rows).toHaveLength(0);
  });

  it('CHECKs do banco: tipo fora da lista e tamanho acima de 100 KB', async () => {
    await expect(
      withScope(h.app.db, w.ana.id, (tx) =>
        tx
          .insert(userAvatars)
          .values({ userId: w.ana.id, content: SVG, mimeType: 'image/svg+xml' as 'image/png' }),
      ),
    ).rejects.toMatchObject({ cause: { code: '23514' } });
    await expect(
      withScope(h.app.db, w.ana.id, (tx) =>
        tx
          .insert(userAvatars)
          .values({ userId: w.ana.id, content: Buffer.alloc(102_401), mimeType: 'image/png' }),
      ),
    ).rejects.toMatchObject({ cause: { code: '23514' } });
  });
});
