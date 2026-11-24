import { createHash, randomBytes, randomUUIDv7 } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  PASSWORD,
  createHarness,
  createHouseholdFixture,
  getMe,
  registerUser,
  sessionCookie,
  signIn,
  signOut,
  signUp,
} from '../support/harness.js';

const h = createHarness();

beforeEach(() => h.reset());
afterAll(() => h.close());

async function createInvite(
  householdId: string,
  invitedBy: string,
  opts: { email?: string; expiresAt?: Date; acceptedAt?: Date } = {},
): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const hash = createHash('sha256').update(token).digest('hex');
  const createdAt = new Date(Date.now() - 60_000);
  await h.owner.pool.query(
    `insert into household_invites
       (id, household_id, invited_by_user_id, email, token_hash, created_at, expires_at, accepted_at, accepted_by_user_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      randomUUIDv7(),
      householdId,
      invitedBy,
      opts.email ?? null,
      hash,
      createdAt,
      opts.expiresAt ?? new Date(Date.now() + 7 * 24 * 3600 * 1000),
      opts.acceptedAt ?? null,
      opts.acceptedAt ? invitedBy : null,
    ],
  );
  return token;
}

describe('cadastro fechado', () => {
  it('e-mail na allowlist cadastra, abre sessão e recebe as 19 categorias padrão', async () => {
    const res = await signUp(h.server, { email: 'Sandro@Exemplo.com', name: '  Sandro ' });
    expect(res.statusCode).toBe(200);
    const { user } = res.json<{ user: { id: string; email: string; name: string } }>();
    expect(user.email).toBe('sandro@exemplo.com');
    expect(user.name).toBe('Sandro');

    const { rows } = await h.owner.pool.query<{ display_name: string }>(
      'select display_name from users where id = $1',
      [user.id],
    );
    expect(rows[0]?.display_name).toBe('Sandro');

    const cats = await h.owner.pool.query<{ kind: string; n: string }>(
      'select kind, count(*) as n from categories where owner_id = $1 group by kind order by kind',
      [user.id],
    );
    expect(cats.rows).toEqual([
      { kind: 'expense', n: '14' },
      { kind: 'income', n: '5' },
    ]);

    const me = await getMe(h.server, sessionCookie(res));
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ displayName: 'Sandro', email: 'sandro@exemplo.com' });
  });

  it('e-mail fora da allowlist e sem convite é recusado (403) e nada é criado', async () => {
    const res = await signUp(h.server, { email: 'intruso@exemplo.com', name: 'Intruso' });
    expect(res.statusCode).toBe(403);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.json()).toMatchObject({ status: 403, code: 'signup_not_allowed' });
    const { rows } = await h.owner.pool.query('select 1 from users');
    expect(rows).toHaveLength(0);
  });

  it('convite válido libera o cadastro de quem não está na allowlist', async () => {
    const sandro = await registerUser(h.server, 'sandro@exemplo.com', 'Sandro');
    const household = await createHouseholdFixture(h, 'Casa', [sandro.id]);
    const token = await createInvite(household, sandro.id);
    const res = await signUp(h.server, {
      email: 'convidada@exemplo.com',
      name: 'Convidada',
      inviteToken: token,
    });
    expect(res.statusCode).toBe(200);
  });

  it('convite expirado, já usado, inexistente ou de outro e-mail não libera', async () => {
    const sandro = await registerUser(h.server, 'sandro@exemplo.com', 'Sandro');
    const household = await createHouseholdFixture(h, 'Casa', [sandro.id]);
    const expired = await createInvite(household, sandro.id, {
      expiresAt: new Date(Date.now() - 1000),
    });
    const used = await createInvite(household, sandro.id, { acceptedAt: new Date() });
    const forOther = await createInvite(household, sandro.id, { email: 'outra@exemplo.com' });
    for (const inviteToken of [expired, used, forOther, 'token-que-nao-existe']) {
      const res = await signUp(h.server, {
        email: 'convidada@exemplo.com',
        name: 'Convidada',
        inviteToken,
      });
      expect(res.statusCode, inviteToken).toBe(403);
    }
  });

  it('display_name é obrigatório', async () => {
    for (const name of ['', '   ']) {
      const res = await signUp(h.server, { email: 'sandro@exemplo.com', name });
      expect(res.statusCode).toBe(400);
      expect(res.json<{ code: string }>().code).toMatch(/invalid_display_name|validation/);
    }
  });

  it('senha curta ou comum é recusada', async () => {
    const short = await signUp(h.server, {
      email: 'sandro@exemplo.com',
      name: 'Sandro',
      password: 'curta123',
    });
    expect(short.statusCode).toBe(400);
    const common = await signUp(h.server, {
      email: 'sandro@exemplo.com',
      name: 'Sandro',
      password: '1234567890',
    });
    expect(common.statusCode).toBe(400);
    expect(common.json()).toMatchObject({ code: 'password_too_common' });
  });

  it('senha guardada com argon2id (parâmetros OWASP)', async () => {
    const { id } = await registerUser(h.server, 'sandro@exemplo.com', 'Sandro');
    const { rows } = await h.owner.pool.query<{ password: string }>(
      "select password from accounts where user_id = $1 and provider_id = 'credential'",
      [id],
    );
    expect(rows[0]?.password).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it('cookie de sessão httpOnly, sameSite=lax, path=/ (secure só em produção)', async () => {
    const res = await signUp(h.server, { email: 'sandro@exemplo.com', name: 'Sandro' });
    const cookie = res.cookies.find((c) => c.name === 'financas.session_token');
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' });
    expect(cookie?.secure).toBeFalsy();
  });
});

describe('login e logout', () => {
  beforeEach(async () => {
    await registerUser(h.server, 'sandro@exemplo.com', 'Sandro');
  });

  it('login correto abre sessão', async () => {
    const res = await signIn(h.server, { email: 'sandro@exemplo.com' });
    expect(res.statusCode).toBe(200);
    const me = await getMe(h.server, sessionCookie(res));
    expect(me.json()).toMatchObject({ displayName: 'Sandro' });
  });

  it('senha errada e e-mail inexistente dão a mesma mensagem genérica (401)', async () => {
    const wrong = await signIn(h.server, {
      email: 'sandro@exemplo.com',
      password: 'errada-errada',
    });
    const unknown = await signIn(h.server, { email: 'ninguem@exemplo.com' });
    for (const res of [wrong, unknown]) {
      expect(res.statusCode).toBe(401);
      expect(res.json()).toMatchObject({
        code: 'invalid_email_or_password',
        detail: 'E-mail ou senha inválidos.',
      });
    }
  });

  it('o token da sessão fica só no cookie httpOnly (fora do JSON)', async () => {
    const res = await signIn(h.server, { email: 'sandro@exemplo.com' });
    expect(res.json()).not.toHaveProperty('token');
    const session = await h.server.inject({
      method: 'GET',
      url: '/api/auth/get-session',
      headers: { cookie: sessionCookie(res) },
    });
    expect(session.statusCode).toBe(200);
    const body = session.json<{ session: Record<string, unknown>; user: { name: string } }>();
    expect(body.user.name).toBe('Sandro');
    expect(body.session).not.toHaveProperty('token');
  });

  it('logout invalida a sessão no servidor', async () => {
    const cookie = sessionCookie(await signIn(h.server, { email: 'sandro@exemplo.com' }));
    expect((await getMe(h.server, cookie)).statusCode).toBe(200);
    const out = await signOut(h.server, cookie);
    expect(out.statusCode).toBe(200);
    // Reusar o cookie antigo (ex.: roubado) não funciona mais.
    expect((await getMe(h.server, cookie)).statusCode).toBe(401);
    const { rows } = await h.owner.pool.query('select 1 from sessions');
    expect(rows).toHaveLength(1); // só a sessão do cadastro (beforeEach)
  });

  it('login com Origin de outro site é bloqueado (CSRF)', async () => {
    const res = await signIn(
      h.server,
      { email: 'sandro@exemplo.com' },
      { origin: 'https://evil.example' },
    );
    expect(res.statusCode).toBe(403);
  });
});

describe('rate limit no banco', () => {
  beforeEach(async () => {
    await registerUser(h.server, 'sandro@exemplo.com', 'Sandro');
  });

  it('5 tentativas / 15 min por IP + e-mail; outro e-mail do mesmo IP segue liberado', async () => {
    for (let i = 0; i < 5; i++) {
      const res = await signIn(h.server, {
        email: 'sandro@exemplo.com',
        password: `errada-${String(i)}`,
      });
      expect(res.statusCode).toBe(401);
    }
    const blocked = await signIn(h.server, { email: 'sandro@exemplo.com' });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['content-type']).toContain('application/problem+json');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);

    const other = await signIn(h.server, { email: 'laura@exemplo.com' });
    expect(other.statusCode).toBe(401);

    const { rows } = await h.owner.pool.query<{ key: string }>(
      "select key from rate_limits where key like 'sign-in:%'",
    );
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows.every((r) => !r.key.includes('@'))).toBe(true); // e-mail não vai em claro
  });

  it('o bloqueio sobrevive a outra instância (estado no banco, não em memória)', async () => {
    for (let i = 0; i < 5; i++) {
      await signIn(h.server, { email: 'sandro@exemplo.com', password: `errada-${String(i)}` });
    }
    const other = createHarness();
    try {
      const res = await signIn(other.server, { email: 'sandro@exemplo.com' });
      expect(res.statusCode).toBe(429);
    } finally {
      await other.close();
    }
  });

  it('senha certa depois do bloqueio continua bloqueada até a janela passar', async () => {
    for (let i = 0; i < 5; i++) {
      await signIn(h.server, { email: 'sandro@exemplo.com', password: `errada-${String(i)}` });
    }
    const res = await signIn(h.server, { email: 'sandro@exemplo.com', password: PASSWORD });
    expect(res.statusCode).toBe(429);
  });
});
