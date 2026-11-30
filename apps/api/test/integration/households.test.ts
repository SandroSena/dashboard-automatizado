/**
 * Casal: criação, convite, acertos, sair do casal e excluir conta (Postgres real, relógio do
 * sistema — `left_at`/`created_at` vêm do now() do banco).
 */
import {
  householdBalanceSchema,
  householdMembersResponseSchema,
  householdResponseSchema,
  invitePreviewSchema,
  listSettlementsResponseSchema,
  listTransactionsResponseSchema,
  meResponseSchema,
  monthlySummarySchema,
  searchResponseSchema,
  settlementSchema,
  spendingByMemberSchema,
} from '@repo/shared';
import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { withScope } from '../../src/infra/db/scope.js';
import {
  call,
  categoryId,
  createHarness,
  createToken,
  createWorld,
  registerUser,
  sessionCookie,
  signIn,
  signUp,
  type Person,
  type World,
} from '../support/harness.js';

const h = createHarness({
  SIGNUP_ALLOWLIST:
    'sandro@exemplo.com,laura@exemplo.com,ana@exemplo.com,bruno@exemplo.com,carla@exemplo.com,dani@exemplo.com',
});

beforeEach(() => h.reset());
afterAll(() => h.close());

async function soloHousehold(owner: Person, name = 'Solo'): Promise<string> {
  const res = await call(h.server, 'POST', '/api/households', {
    cookie: owner.cookie,
    body: { name },
  });
  if (res.statusCode !== 201) throw new Error(`casal: ${res.statusCode} ${res.body}`);
  return householdResponseSchema.parse(res.json()).id;
}

async function invite(owner: Person, householdId: string, email?: string) {
  const res = await call(h.server, 'POST', `/api/households/${householdId}/invites`, {
    cookie: owner.cookie,
    body: email ? { email } : {},
  });
  if (res.statusCode !== 201) throw new Error(`convite: ${res.statusCode} ${res.body}`);
  return res.json<{ token: string; url: string; expiresAt: string }>();
}

const settle = (by: Person, householdId: string, from: string, to: string, amountCents: number) =>
  call(h.server, 'POST', `/api/households/${householdId}/settlements`, {
    cookie: by.cookie,
    body: { fromUserId: from, toUserId: to, amountCents, settledOn: '2026-11-24' },
  });

describe('criar casal e convidar', () => {
  it('quem cria vira owner, ganha 14 categorias de despesa; convite → aceite', async () => {
    const sandro = await registerUser(h.server, 'sandro@exemplo.com', 'Sandro');
    const created = await call(h.server, 'POST', '/api/households', {
      cookie: sandro.cookie,
      body: { name: 'Nossa casa' },
    });
    expect(created.statusCode).toBe(201);
    const household = householdResponseSchema.parse(created.json());
    expect(household).toMatchObject({ name: 'Nossa casa', role: 'owner' });
    const { rows } = await h.owner.pool.query<{ n: number }>(
      "select count(*)::int as n from categories where household_id = $1 and kind = 'expense'",
      [household.id],
    );
    expect(rows[0]?.n).toBe(14);

    const inv = await invite(sandro, household.id);
    expect(inv.url).toBe(`http://localhost:5173/convite#${inv.token}`);
    const { rows: stored } = await h.owner.pool.query<{ token_hash: string }>(
      'select token_hash from household_invites',
    );
    expect(stored[0]?.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored[0]?.token_hash).not.toBe(inv.token);

    // Tela de aceite sem login: dados mínimos.
    const preview = await call(h.server, 'POST', '/api/invites/preview', {
      body: { token: inv.token },
    });
    expect(preview.statusCode).toBe(200);
    expect(invitePreviewSchema.parse(preview.json())).toMatchObject({
      status: 'pending',
      householdName: 'Nossa casa',
      invitedByName: 'Sandro',
      emailRestricted: false,
    });
    expect(
      (await call(h.server, 'POST', '/api/invites/preview', { body: { token: 'x'.repeat(43) } }))
        .statusCode,
    ).toBe(404);

    const laura = await registerUser(h.server, 'laura@exemplo.com', 'Laura');
    const accepted = await call(h.server, 'POST', '/api/invites/accept', {
      cookie: laura.cookie,
      body: { token: inv.token },
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json()).toEqual({ householdId: household.id });
    const me = meResponseSchema.parse(
      (await call(h.server, 'GET', '/api/me', { cookie: laura.cookie })).json(),
    );
    expect(me.households[0]?.members.map((m) => [m.displayName, m.joinOrder, m.former])).toEqual([
      ['Sandro', 1, false],
      ['Laura', 2, false],
    ]);
    // Uso único e casal cheio.
    const ana = await registerUser(h.server, 'ana@exemplo.com', 'Ana');
    const again = await call(h.server, 'POST', '/api/invites/accept', {
      cookie: ana.cookie,
      body: { token: inv.token },
    });
    expect(again.statusCode).toBe(409);
    const full = await call(h.server, 'POST', `/api/households/${household.id}/invites`, {
      cookie: sandro.cookie,
      body: {},
    });
    expect(full.statusCode).toBe(409);
  });

  it('cadastro com inviteToken (fora da allowlist) já entra no casal', async () => {
    const sandro = await registerUser(h.server, 'sandro@exemplo.com', 'Sandro');
    const household = householdResponseSchema.parse(
      (
        await call(h.server, 'POST', '/api/households', {
          cookie: sandro.cookie,
          body: { name: 'Casa' },
        })
      ).json(),
    );
    const inv = await invite(sandro, household.id, 'convidada@exemplo.com');
    const res = await signUp(h.server, {
      email: 'convidada@exemplo.com',
      name: 'Convidada',
      inviteToken: inv.token,
    });
    expect(res.statusCode).toBe(200);
    const me = meResponseSchema.parse(
      (await call(h.server, 'GET', '/api/me', { cookie: sessionCookie(res) })).json(),
    );
    expect(me.households.map((x) => x.id)).toEqual([household.id]);
  });

  it('convite restrito a outro e-mail → 403; não-membro não convida (404)', async () => {
    const w = await createWorld(h);
    const carla = await registerUser(h.server, 'carla@exemplo.com', 'Carla');
    const dani = await registerUser(h.server, 'dani@exemplo.com', 'Dani');
    const solo = await soloHousehold(carla);
    const inv = await invite(carla, solo, 'outra@exemplo.com');
    const res = await call(h.server, 'POST', '/api/invites/accept', {
      cookie: dani.cookie,
      body: { token: inv.token },
    });
    expect(res.statusCode).toBe(403);
    expect(
      (
        await call(h.server, 'POST', `/api/households/${w.casa}/invites`, {
          cookie: w.ana.cookie,
          body: {},
        })
      ).statusCode,
    ).toBe(404);
  });
});

describe('um casal ativo por pessoa', () => {
  it('criar casal ou aceitar convite estando em outro → 409 already_in_household', async () => {
    const w = await createWorld(h);
    const create = await call(h.server, 'POST', '/api/households', {
      cookie: w.ana.cookie,
      body: { name: 'Segundo' },
    });
    expect(create.statusCode).toBe(409);
    expect(create.json()).toMatchObject({
      code: 'already_in_household',
      meta: { household: { id: w.ape, name: 'Apê' } },
    });
    const carla = await registerUser(h.server, 'carla@exemplo.com', 'Carla');
    const inv = await invite(carla, await soloHousehold(carla));
    const accept = await call(h.server, 'POST', '/api/invites/accept', {
      cookie: w.bruno.cookie,
      body: { token: inv.token },
    });
    expect(accept.statusCode).toBe(409);
    expect(accept.json()).toMatchObject({
      code: 'already_in_household',
      meta: { household: { id: w.ape } },
    });
    // Nada gravado: o convite continua pendente.
    const preview = await call(h.server, 'POST', '/api/invites/preview', {
      body: { token: inv.token },
    });
    expect(invitePreviewSchema.parse(preview.json()).status).toBe('pending');
  });

  it('o banco também garante (índice único parcial)', async () => {
    const w = await createWorld(h);
    const carla = await registerUser(h.server, 'carla@exemplo.com', 'Carla');
    const solo = await soloHousehold(carla);
    await expect(
      h.owner.pool.query(
        "insert into household_members (household_id, user_id, role) values ($1, $2, 'member')",
        [solo, w.ana.id],
      ),
    ).rejects.toMatchObject({ code: '23505', constraint: 'household_members_one_active_uq' });
  });
});

describe('voltar ao mesmo casal', () => {
  const householdExpense = (w: World, by: Person, paidBy: string, cents: number, desc: string) =>
    categoryId(h, { householdId: w.casa }, 'utilities').then((cat) =>
      call(h.server, 'POST', '/api/transactions', {
        cookie: by.cookie,
        body: {
          context: 'household',
          householdId: w.casa,
          type: 'expense',
          amountCents: cents,
          categoryId: cat,
          occurredOn: '2026-11-24',
          description: desc,
          paidByUserId: paidBy,
        },
      }),
    );

  async function lauraLeft(): Promise<World> {
    const w = await createWorld(h);
    expect((await settle(w.laura, w.casa, w.laura.id, w.sandro.id, 61_235)).statusCode).toBe(201);
    const left = await call(h.server, 'POST', `/api/households/${w.casa}/leave`, {
      cookie: w.laura.cookie,
    });
    expect(left.statusCode).toBe(200);
    return w;
  }

  it('convite novo: reativa (mesma cor), acerto recomeça e o histórico completo volta', async () => {
    const w = await lauraLeft();
    // Fora do casal: Sandro lança; Laura não vê nada.
    expect(
      (await householdExpense(w, w.sandro, w.sandro.id, 20_000, 'Água (fora)')).statusCode,
    ).toBe(201);
    const outside = searchResponseSchema.parse(
      (
        await call(h.server, 'GET', '/api/search', { cookie: w.laura.cookie, query: { q: 'água' } })
      ).json(),
    );
    expect(outside.total).toBe(0);

    const inv = await invite(w.sandro, w.casa);
    const back = await call(h.server, 'POST', '/api/invites/accept', {
      cookie: w.laura.cookie,
      body: { token: inv.token },
    });
    expect(back.statusCode).toBe(200);
    const members = householdMembersResponseSchema.parse(
      (
        await call(h.server, 'GET', `/api/households/${w.casa}/members`, { cookie: w.laura.cookie })
      ).json(),
    );
    expect(members.members.map((m) => [m.displayName, m.joinOrder, m.former, m.leftAt])).toEqual([
      ['Sandro', 1, false, null],
      ['Laura', 2, false, null],
    ]);
    // Histórico completo (inclusive o período em que esteve fora) volta a ser visível.
    const list = listTransactionsResponseSchema.parse(
      (
        await call(h.server, 'GET', '/api/transactions', {
          cookie: w.laura.cookie,
          query: { context: 'household', householdId: w.casa, limit: 100 },
        })
      ).json(),
    );
    expect(list.items).toHaveLength(10);
    expect(list.items.some((t) => t.description === 'Água (fora)')).toBe(true);
    // O acerto recomeça na reentrada (a despesa do período fora não entra).
    const fresh = householdBalanceSchema.parse(
      (
        await call(h.server, 'GET', `/api/households/${w.casa}/balance`, { cookie: w.laura.cookie })
      ).json(),
    );
    expect(fresh).toMatchObject({ status: 'settled', amountCents: 0 });
    expect(fresh.since).not.toBeNull();
    expect((await householdExpense(w, w.laura, w.laura.id, 3_001, 'Gás')).statusCode).toBe(201);
    const after = householdBalanceSchema.parse(
      (
        await call(h.server, 'GET', `/api/households/${w.casa}/balance`, {
          cookie: w.sandro.cookie,
        })
      ).json(),
    );
    expect(after).toMatchObject({
      status: 'owed',
      debtorUserId: w.sandro.id,
      creditorUserId: w.laura.id,
      amountCents: 1_500,
    });
  });

  it('em outro casal ativo → 409; sem convite pendente o banco recusa a reativação', async () => {
    const w = await lauraLeft();
    const inv = await invite(w.sandro, w.casa);
    await soloHousehold(w.laura, 'Meu');
    const busy = await call(h.server, 'POST', '/api/invites/accept', {
      cookie: w.laura.cookie,
      body: { token: inv.token },
    });
    expect(busy.statusCode).toBe(409);
    expect(busy.json()).toMatchObject({ code: 'already_in_household' });
    const { rows } = await h.owner.pool.query<{ left_at: Date | null }>(
      'select left_at from household_members where household_id = $1 and user_id = $2',
      [w.casa, w.laura.id],
    );
    expect(rows[0]?.left_at).not.toBeNull();
    await expect(
      withScope(h.app.db, w.laura.id, (tx) =>
        tx.execute(sql`select app.rejoin_household(${w.casa}::uuid)`),
      ),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
  });
});

describe('acertos', () => {
  it('registrar, listar e excluir; só membros ativos; outro casal 404', async () => {
    const w = await createWorld(h);
    const res = await settle(w.laura, w.casa, w.laura.id, w.sandro.id, 20_000);
    expect(res.statusCode).toBe(201);
    const s = settlementSchema.parse(res.json());
    const list = listSettlementsResponseSchema.parse(
      (
        await call(h.server, 'GET', `/api/households/${w.casa}/settlements`, {
          cookie: w.sandro.cookie,
        })
      ).json(),
    );
    expect(list.items.map((x) => x.amountCents)).toEqual([20_000, 10_000]);
    const balance = householdBalanceSchema.parse(
      (
        await call(h.server, 'GET', `/api/households/${w.casa}/balance`, {
          cookie: w.sandro.cookie,
        })
      ).json(),
    );
    expect(balance.amountCents).toBe(41_235);
    expect((await settle(w.sandro, w.casa, w.sandro.id, w.ana.id, 100)).statusCode).toBe(422);
    expect((await settle(w.ana, w.casa, w.sandro.id, w.laura.id, 100)).statusCode).toBe(404);
    expect(
      (
        await call(h.server, 'DELETE', `/api/households/${w.casa}/settlements/${s.id}`, {
          cookie: w.ana.cookie,
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await call(h.server, 'DELETE', `/api/households/${w.casa}/settlements/${s.id}`, {
          cookie: w.sandro.cookie,
        })
      ).statusCode,
    ).toBe(204);
  });
});

describe('sair do casal', () => {
  async function worldSettled(): Promise<World> {
    const w = await createWorld(h);
    expect((await settle(w.laura, w.casa, w.laura.id, w.sandro.id, 61_235)).statusCode).toBe(201);
    return w;
  }

  it('saldo pendente bloqueia (409 com valor e direção, para os dois lados)', async () => {
    const w = await createWorld(h);
    const res = await call(h.server, 'POST', `/api/households/${w.casa}/leave`, {
      cookie: w.laura.cookie,
    });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({
      code: 'conflict',
      meta: {
        reason: 'balance_pending',
        amountCents: 61_235,
        direction: 'you_owe',
        counterpartUserId: w.sandro.id,
      },
    });
    const asSandro = await call(h.server, 'POST', `/api/households/${w.casa}/leave`, {
      cookie: w.sandro.cookie,
    });
    expect(asSandro.json()).toMatchObject({
      meta: { direction: 'owed_to_you', amountCents: 61_235 },
    });
    // Acerto com data futura não zera o saldo antes da data (revisão 2026-11-30, ADR 0024).
    const future = await call(h.server, 'POST', `/api/households/${w.casa}/settlements`, {
      cookie: w.laura.cookie,
      body: {
        fromUserId: w.laura.id,
        toUserId: w.sandro.id,
        amountCents: 61_235,
        settledOn: '2099-12-31',
      },
    });
    expect(future.statusCode).toBe(201);
    const stillPending = await call(h.server, 'POST', `/api/households/${w.casa}/leave`, {
      cookie: w.laura.cookie,
    });
    expect(stillPending.json()).toMatchObject({
      meta: { reason: 'balance_pending', amountCents: 61_235 },
    });
    const { rows } = await h.owner.pool.query(
      'select 1 from household_members where household_id = $1 and left_at is not null',
      [w.casa],
    );
    expect(rows).toHaveLength(0);
  });

  it('com saldo zerado: ex-membro perde todo acesso (inclusive por token); quem fica vê o histórico', async () => {
    const w = await worldSettled();
    const lauraToken = await createToken(h, w.laura, ['read']);
    const left = await call(h.server, 'POST', `/api/households/${w.casa}/leave`, {
      cookie: w.laura.cookie,
    });
    expect(left.statusCode).toBe(200);
    expect(left.json()).toEqual({ householdId: w.casa, archived: false });

    // Ex-membro: nada do casal.
    for (const url of [
      `/api/households/${w.casa}/balance`,
      `/api/households/${w.casa}/members`,
      `/api/households/${w.casa}/settlements`,
      `/api/households/${w.casa}/spending-by-member`,
    ]) {
      expect((await call(h.server, 'GET', url, { cookie: w.laura.cookie })).statusCode).toBe(404);
      expect((await call(h.server, 'GET', url, { token: lauraToken.token })).statusCode).toBe(404);
    }
    const summary = await call(h.server, 'GET', '/api/dashboard/summary', {
      cookie: w.laura.cookie,
      query: { context: 'household', householdId: w.casa },
    });
    expect(summary.statusCode).toBe(404);
    const list = listTransactionsResponseSchema.parse(
      (
        await call(h.server, 'GET', '/api/transactions', {
          token: lauraToken.token,
          query: { limit: 100 },
        })
      ).json(),
    );
    expect(list.items.every((t) => t.context === 'personal')).toBe(true);
    const search = searchResponseSchema.parse(
      (
        await call(h.server, 'GET', '/api/search', {
          cookie: w.laura.cookie,
          query: { q: 'hortifruti' },
        })
      ).json(),
    );
    expect(search.households).toEqual([]);
    expect(search.total).toBe(0);
    const me = meResponseSchema.parse(
      (await call(h.server, 'GET', '/api/me', { cookie: w.laura.cookie })).json(),
    );
    expect(me.households).toEqual([]);
    const consolidated = await call(h.server, 'GET', '/api/dashboard/consolidated', {
      cookie: w.laura.cookie,
      query: { month: '2026-11' },
    });
    expect(consolidated.json()).toMatchObject({ householdShareCents: 0, households: [] });

    // Quem ficou: histórico intacto, ex-membro marcado com a mesma ordem/cor.
    const members = householdMembersResponseSchema.parse(
      (
        await call(h.server, 'GET', `/api/households/${w.casa}/members`, {
          cookie: w.sandro.cookie,
        })
      ).json(),
    );
    expect(members.members.map((m) => [m.displayName, m.joinOrder, m.former])).toEqual([
      ['Sandro', 1, false],
      ['Laura', 2, true],
    ]);
    expect(members.members[1]?.leftAt).not.toBeNull();
    const spending = spendingByMemberSchema.parse(
      (
        await call(h.server, 'GET', `/api/households/${w.casa}/spending-by-member`, {
          cookie: w.sandro.cookie,
          query: { from: '2026-11', to: '2026-11' },
        })
      ).json(),
    );
    expect(spending.totalCents).toBe(154_950);
    expect(spending.members.find((m) => m.userId === w.laura.id)).toMatchObject({
      former: true,
      paidCents: 16_240,
    });
    const balance = householdBalanceSchema.parse(
      (
        await call(h.server, 'GET', `/api/households/${w.casa}/balance`, {
          cookie: w.sandro.cookie,
        })
      ).json(),
    );
    expect(balance).toMatchObject({ status: 'settled', amountCents: 0 });
    expect(balance.since).not.toBeNull();

    // Ex-membro não é paid_by de despesa nova nem parte de acerto novo.
    const cat = await categoryId(h, { householdId: w.casa }, 'groceries');
    const paidByFormer = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      body: {
        context: 'household',
        householdId: w.casa,
        type: 'expense',
        amountCents: 1_000,
        categoryId: cat,
        occurredOn: '2026-11-24',
        description: 'Pão',
        paidByUserId: w.laura.id,
      },
    });
    expect(paidByFormer.statusCode).toBe(422);
    expect((await settle(w.sandro, w.casa, w.sandro.id, w.laura.id, 100)).statusCode).toBe(422);
    // Defesa no banco também (trigger), mesmo sem passar pelo domínio.
    await expect(
      h.owner.pool.query(
        `insert into settlements (id, household_id, from_user_id, to_user_id, amount_cents, settled_on, created_by_user_id)
         values (gen_random_uuid(), $1, $2, $3, 100, '2026-11-24', $2)`,
        [w.casa, w.sandro.id, w.laura.id],
      ),
    ).rejects.toMatchObject({ constraint: 'settlements_active_members_chk' });

    // Quem ficou pode convidar outra pessoa — mas Ana já está ativa no Apê (um casal por pessoa).
    const inv = await invite(w.sandro, w.casa);
    const busy = await call(h.server, 'POST', '/api/invites/accept', {
      cookie: w.ana.cookie,
      body: { token: inv.token },
    });
    expect(busy.statusCode).toBe(409);
    expect(busy.json()).toMatchObject({
      code: 'already_in_household',
      meta: { household: { id: w.ape, name: 'Apê' } },
    });
    // Sandro, sozinho no casal, lança uma despesa: quem entrar depois não herda a metade.
    const solo = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.sandro.cookie,
      body: {
        context: 'household',
        householdId: w.casa,
        type: 'expense',
        amountCents: 1_000,
        categoryId: cat,
        occurredOn: '2026-11-24',
        description: 'Mercado sozinho',
        paidByUserId: w.sandro.id,
      },
    });
    expect(solo.statusCode).toBe(201);
    // Uma pessoa sem casal entra; o acerto começa do zero com ela.
    const carla = await registerUser(h.server, 'carla@exemplo.com', 'Carla');
    expect(
      (
        await call(h.server, 'POST', '/api/invites/accept', {
          cookie: carla.cookie,
          body: { token: inv.token },
        })
      ).statusCode,
    ).toBe(200);
    const fresh = householdBalanceSchema.parse(
      (
        await call(h.server, 'GET', `/api/households/${w.casa}/balance`, { cookie: carla.cookie })
      ).json(),
    );
    expect(fresh.status).toBe('settled');
    expect(fresh.members.map((m) => m.userId).sort()).toEqual([w.sandro.id, carla.id].sort());
  });

  it('o último a sair arquiva o casal (ninguém acessa) e convites pendentes são revogados', async () => {
    const w = await worldSettled();
    const inv = await invite(w.sandro, w.casa).catch(() => null);
    expect(inv).toBeNull(); // casal cheio: sem convite
    expect(
      (await call(h.server, 'POST', `/api/households/${w.casa}/leave`, { cookie: w.laura.cookie }))
        .statusCode,
    ).toBe(200);
    const pending = await invite(w.sandro, w.casa);
    const last = await call(h.server, 'POST', `/api/households/${w.casa}/leave`, {
      cookie: w.sandro.cookie,
    });
    expect(last.json()).toEqual({ householdId: w.casa, archived: true });
    const { rows } = await h.owner.pool.query<{ archived_at: Date | null }>(
      'select archived_at from households where id = $1',
      [w.casa],
    );
    expect(rows[0]?.archived_at).not.toBeNull();
    expect(
      invitePreviewSchema.parse(
        (
          await call(h.server, 'POST', '/api/invites/preview', { body: { token: pending.token } })
        ).json(),
      ).status,
    ).toBe('revoked');
    expect(
      (
        await call(h.server, 'GET', `/api/households/${w.casa}/balance`, {
          cookie: w.sandro.cookie,
        })
      ).statusCode,
    ).toBe(404);
    const { rows: tx } = await h.owner.pool.query<{ n: number }>(
      'select count(*)::int as n from transactions where household_id = $1',
      [w.casa],
    );
    expect(tx[0]?.n).toBe(9); // histórico preservado, apenas sem acesso
  });

  it('token pessoal não pode sair do casal (só sessão)', async () => {
    const w = await worldSettled();
    const t = await createToken(h, w.laura, ['read', 'write']);
    const res = await call(h.server, 'POST', `/api/households/${w.casa}/leave`, { token: t.token });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'session_required' });
  });
});

describe('excluir conta', () => {
  it('exige e-mail confere e nenhum casal ativo (409 com os casais)', async () => {
    const w = await createWorld(h);
    const wrong = await call(h.server, 'DELETE', '/api/me', {
      cookie: w.laura.cookie,
      body: { confirmEmail: 'outra@exemplo.com' },
    });
    expect(wrong.statusCode).toBe(422);
    const active = await call(h.server, 'DELETE', '/api/me', {
      cookie: w.laura.cookie,
      body: { confirmEmail: 'Laura@Exemplo.com' },
    });
    expect(active.statusCode).toBe(409);
    expect(active.json()).toMatchObject({
      meta: { reason: 'active_households', households: [{ id: w.casa, name: 'Casa' }] },
    });
  });

  it('apaga dados pessoais, anonimiza, mantém o histórico do casal; e-mail fica livre', async () => {
    const w = await createWorld(h);
    await settle(w.laura, w.casa, w.laura.id, w.sandro.id, 61_235);
    await createToken(h, w.laura);
    await call(h.server, 'PUT', '/api/dashboard/layout', {
      cookie: w.laura.cookie,
      body: { context: 'personal', layout: { version: 1, widgets: [] } },
    });
    await call(h.server, 'PATCH', '/api/me', {
      cookie: w.laura.cookie,
      body: { dashboardHintDismissed: true },
    });
    expect(
      (await call(h.server, 'POST', `/api/households/${w.casa}/leave`, { cookie: w.laura.cookie }))
        .statusCode,
    ).toBe(200);
    const res = await call(h.server, 'DELETE', '/api/me', {
      cookie: w.laura.cookie,
      body: { confirmEmail: 'laura@exemplo.com' },
    });
    expect(res.statusCode).toBe(204);

    const count = async (sql: string): Promise<number> =>
      (await h.owner.pool.query<{ n: number }>(sql, [w.laura.id])).rows[0]?.n ?? -1;
    expect(await count('select count(*)::int as n from transactions where owner_id = $1')).toBe(0);
    expect(await count('select count(*)::int as n from categories where owner_id = $1')).toBe(0);
    expect(await count('select count(*)::int as n from budgets where owner_id = $1')).toBe(0);
    expect(await count('select count(*)::int as n from dashboard_layouts where user_id = $1')).toBe(
      0,
    );
    expect(
      await count('select count(*)::int as n from personal_access_tokens where user_id = $1'),
    ).toBe(0);
    expect(await count('select count(*)::int as n from sessions where user_id = $1')).toBe(0);
    expect(await count('select count(*)::int as n from accounts where user_id = $1')).toBe(0);
    expect(
      await count(
        "select count(*)::int as n from household_invites where email = 'laura@exemplo.com' and $1::uuid is not null",
      ),
    ).toBe(0);
    const { rows } = await h.owner.pool.query<{
      email: string | null;
      display_name: string;
      deleted_at: Date | null;
      dashboard_hint_dismissed_at: Date | null;
    }>(
      'select email, display_name, deleted_at, dashboard_hint_dismissed_at from users where id = $1',
      [w.laura.id],
    );
    expect(rows[0]).toMatchObject({
      email: null,
      display_name: 'Ex-membro',
      dashboard_hint_dismissed_at: null,
    });
    expect(rows[0]?.deleted_at).not.toBeNull();

    // Sessão antiga e login com o e-mail antigo falham.
    expect((await call(h.server, 'GET', '/api/me', { cookie: w.laura.cookie })).statusCode).toBe(
      401,
    );
    expect((await signIn(h.server, { email: 'laura@exemplo.com' })).statusCode).toBe(401);

    // Histórico do casal mantido para Sandro, com "Ex-membro".
    const members = householdMembersResponseSchema.parse(
      (
        await call(h.server, 'GET', `/api/households/${w.casa}/members`, {
          cookie: w.sandro.cookie,
        })
      ).json(),
    );
    expect(members.members[1]).toMatchObject({
      displayName: 'Ex-membro',
      former: true,
      joinOrder: 2,
    });
    const summary = monthlySummarySchema.parse(
      (
        await call(h.server, 'GET', '/api/dashboard/summary', {
          cookie: w.sandro.cookie,
          query: { context: 'household', householdId: w.casa, month: '2026-11' },
        })
      ).json(),
    );
    expect(summary.expenseCents).toBe(154_950);

    // O e-mail fica livre para novo cadastro (está na allowlist).
    const again = await signUp(h.server, { email: 'laura@exemplo.com', name: 'Laura' });
    expect(again.statusCode).toBe(200);
    const me = meResponseSchema.parse(
      (await call(h.server, 'GET', '/api/me', { cookie: sessionCookie(again) })).json(),
    );
    expect(me.id).not.toBe(w.laura.id);
    expect(me.households).toEqual([]);
  });
});
