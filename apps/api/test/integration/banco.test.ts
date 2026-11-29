/**
 * Banco do lançamento (só pessoal) pela API e pelo MCP, contra o Postgres real (RLS ligado):
 * obrigatório no create pessoal, proibido no casal, PATCH sem voltar a null, filtro `bank`
 * (inclusive `none`), CHECK no banco e `GET /api/dashboard/spending-by-bank` (só pessoal,
 * isolamento por usuário). "Hoje" = 24/11/2026.
 */
import type { Client } from '@modelcontextprotocol/client';
import {
  createTransactionResponseSchema,
  listInstallmentPurchasesResponseSchema,
  listTransactionsResponseSchema,
  spendingByBankSchema,
  transactionSchema,
  type Bank,
} from '@repo/shared';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SANDRO_NOV, SANDRO_OCT, SEED_INSTALLMENT_BANK } from '../../src/infra/db/seed/dev-data.js';
import {
  NOV_24_CLOCK,
  call,
  categoryId,
  createHarness,
  createToken,
  createWorld,
  type Person,
  type World,
} from '../support/harness.js';
import { callTool, mcpClient } from '../support/mcp.js';

const h = createHarness({}, { clock: NOV_24_CLOCK });
let w: World;
const open: Client[] = [];

beforeEach(async () => {
  await h.reset();
  w = await createWorld(h);
});
afterEach(async () => {
  for (const c of open.splice(0)) await c.close();
});
afterAll(() => h.close());

const SEGURO = 31_290;

const post = (person: Person, body: Record<string, unknown>) =>
  call(h.server, 'POST', '/api/transactions', { cookie: person.cookie, body });

const personalBody = async (person: Person, extra: Record<string, unknown> = {}) => ({
  context: 'personal',
  type: 'expense',
  amountCents: 4_500,
  categoryId: await categoryId(h, { ownerId: person.id }, 'restaurants'),
  occurredOn: '2026-11-23',
  description: 'iFood',
  ...extra,
});

const householdBody = async (extra: Record<string, unknown> = {}) => ({
  context: 'household',
  householdId: w.casa,
  type: 'expense',
  amountCents: 8_000,
  categoryId: await categoryId(h, { householdId: w.casa }, 'groceries'),
  occurredOn: '2026-11-23',
  description: 'Mercado do casal',
  paidByUserId: w.sandro.id,
  ...extra,
});

const list = async (person: Person, query: Record<string, string>) => {
  const res = await call(h.server, 'GET', '/api/transactions', {
    cookie: person.cookie,
    query: { limit: '100', ...query },
  });
  expect([res.statusCode, res.statusCode === 200 ? '' : res.body]).toEqual([200, '']);
  return listTransactionsResponseSchema.parse(res.json()).items;
};

describe('POST/PATCH /api/transactions com banco', () => {
  it('pessoal sem banco → 400 (bank); banco inválido → 400; com banco → 201 com bank', async () => {
    const missing = await post(w.sandro, await personalBody(w.sandro));
    expect(missing.statusCode).toBe(400);
    expect(missing.headers['content-type']).toContain('application/problem+json');
    expect(JSON.stringify(missing.json())).toContain('bank');
    const invalid = await post(w.sandro, await personalBody(w.sandro, { bank: 'santander' }));
    expect(invalid.statusCode).toBe(400);
    const nullBank = await post(w.sandro, await personalBody(w.sandro, { bank: null }));
    expect(nullBank.statusCode).toBe(400);

    const ok = await post(w.sandro, await personalBody(w.sandro, { bank: 'itau' }));
    expect(ok.statusCode).toBe(201);
    const [t] = createTransactionResponseSchema.parse(ok.json()).items;
    expect(t?.bank).toBe('itau');
  });

  it('parcelado: todas as parcelas com o mesmo banco', async () => {
    const res = await post(
      w.sandro,
      await personalBody(w.sandro, { amountCents: 90_000, installments: 3, bank: 'bradesco' }),
    );
    expect(res.statusCode).toBe(201);
    const { items } = createTransactionResponseSchema.parse(res.json());
    expect(items.map((t) => t.bank)).toEqual(['bradesco', 'bradesco', 'bradesco']);
    const { rows } = await h.owner.pool.query<{ bank: string }>(
      'select bank from transactions where installment_group_id = $1',
      [items[0]?.installment?.groupId],
    );
    expect(rows.map((r) => r.bank)).toEqual(['bradesco', 'bradesco', 'bradesco']);
  });

  it('casal: sem banco → 201 com bank null; com banco → 400 no create e 422 no PATCH', async () => {
    const withBank = await post(w.sandro, await householdBody({ bank: 'nubank' }));
    expect(withBank.statusCode).toBe(400);
    expect(JSON.stringify(withBank.json())).toContain('Lançamento do casal não tem banco');

    const ok = await post(w.sandro, await householdBody());
    expect(ok.statusCode).toBe(201);
    const [t] = createTransactionResponseSchema.parse(ok.json()).items;
    expect(t?.bank).toBeNull();
    const patch = await call(h.server, 'PATCH', `/api/transactions/${t?.id ?? ''}`, {
      cookie: w.laura.cookie,
      body: { bank: 'itau' },
    });
    // Zod não conhece o contexto do lançamento: a regra vem do domínio (422, como categoria de outro contexto).
    expect(patch.statusCode).toBe(422);
    expect(JSON.stringify(patch.json())).toContain('bank');
  });

  it('PATCH troca o banco (também de lançamento antigo); null → 400; de outra pessoa → 404', async () => {
    const [legacy] = await list(w.sandro, { context: 'personal', bank: 'none' });
    expect(legacy?.bank).toBeNull();
    const id = legacy?.id ?? '';
    const res = await call(h.server, 'PATCH', `/api/transactions/${id}`, {
      cookie: w.sandro.cookie,
      body: { bank: 'nubank' },
    });
    expect(res.statusCode).toBe(200);
    expect(transactionSchema.parse(res.json()).bank).toBe('nubank');
    const toNull = await call(h.server, 'PATCH', `/api/transactions/${id}`, {
      cookie: w.sandro.cookie,
      body: { bank: null },
    });
    expect(toNull.statusCode).toBe(400);
    const foreign = await call(h.server, 'PATCH', `/api/transactions/${id}`, {
      cookie: w.laura.cookie,
      body: { bank: 'itau' },
    });
    expect(foreign.statusCode).toBe(404);
  });

  it('CHECK no banco: casal com banco e valor fora da lista são recusados mesmo sem a API', async () => {
    await expect(
      h.owner.pool.query("update transactions set bank = 'nubank' where household_id = $1", [
        w.casa,
      ]),
    ).rejects.toThrow(/transactions_household_no_bank_chk/);
    await expect(
      h.owner.pool.query("update transactions set bank = 'santander' where owner_id = $1", [
        w.sandro.id,
      ]),
    ).rejects.toThrow(/transactions_bank_chk/);
  });
});

describe('filtro bank em GET /api/transactions e /installment-purchases', () => {
  it('um banco: só pessoais do próprio usuário; none: só pessoais antigos (nunca o casal)', async () => {
    await post(w.laura, await personalBody(w.laura, { bank: 'nubank', description: 'Da Laura' }));
    const nubank = await list(w.sandro, { context: 'all', bank: 'nubank', from: '2026-11-01' });
    expect(nubank.length).toBeGreaterThan(0);
    expect(nubank.every((t) => t.context === 'personal' && t.bank === 'nubank')).toBe(true);
    expect(nubank.some((t) => t.description === 'Da Laura')).toBe(false);
    expect(nubank.every((t) => t.createdByUserId === w.sandro.id)).toBe(true);

    const none = await list(w.sandro, { context: 'all', bank: 'none' });
    // Só outubro de Sandro (antigos): nada do casal, nada da Laura.
    expect(none.length).toBe(SANDRO_OCT.length);
    expect(
      none.every(
        (t) =>
          t.context === 'personal' &&
          t.bank === null &&
          t.createdByUserId === w.sandro.id &&
          t.occurredOn < '2026-11-01',
      ),
    ).toBe(true);
    const coupleNone = await list(w.sandro, {
      context: 'household',
      householdId: w.casa,
      bank: 'none',
    });
    expect(coupleNone).toEqual([]);
    const coupleNubank = await list(w.sandro, {
      context: 'household',
      householdId: w.casa,
      bank: 'nubank',
    });
    expect(coupleNubank).toEqual([]);

    const bad = await call(h.server, 'GET', '/api/transactions', {
      cookie: w.sandro.cookie,
      query: { bank: 'santander' },
    });
    expect(bad.statusCode).toBe(400);
  });

  it('compras parceladas: pelo banco da parcela de referência', async () => {
    const get = async (query: Record<string, string>) =>
      listInstallmentPurchasesResponseSchema.parse(
        (
          await call(h.server, 'GET', '/api/transactions/installment-purchases', {
            cookie: w.sandro.cookie,
            query,
          })
        ).json(),
      );
    expect((await get({ bank: SEED_INSTALLMENT_BANK })).items.map((p) => p.description)).toEqual([
      'Seguro do carro',
    ]);
    expect((await get({ bank: SEED_INSTALLMENT_BANK })).items[0]?.bank).toBe(SEED_INSTALLMENT_BANK);
    expect((await get({ bank: 'itau' })).items).toEqual([]);

    // none: só compra pessoal sem banco (antiga); a compra do casal (sem banco) nunca entra.
    await post(w.sandro, await householdBody({ amountCents: 400_000, installments: 2 }));
    const phone = await post(
      w.sandro,
      await personalBody(w.sandro, {
        amountCents: 90_000,
        installments: 3,
        bank: 'itau',
        description: 'Celular',
      }),
    );
    const group = createTransactionResponseSchema.parse(phone.json()).items[0]?.installment
      ?.groupId;
    await h.owner.pool.query(
      'update transactions set bank = null where installment_group_id = $1',
      [group],
    );
    const none = await get({ bank: 'none' });
    expect(none.items.map((p) => [p.context, p.description, p.bank])).toEqual([
      ['personal', 'Celular', null],
    ]);
    expect(none.purchaseCount).toBe(1);
  });
});

describe('GET /api/dashboard/spending-by-bank', () => {
  const get = (who: Person | { token: string }, query: Record<string, string> = {}) =>
    call(h.server, 'GET', '/api/dashboard/spending-by-bank', {
      ...('token' in who ? { token: who.token } : { cookie: who.cookie }),
      query,
    });

  /** Esperado a partir dos dados do seed: despesas pessoais de nov até hoje + parcela 3/10. */
  function expectedSandroNov(): Map<Bank | null, number> {
    const m = new Map<Bank | null, number>();
    for (const r of SANDRO_NOV) {
      if (r.type === 'income' || r.on > '2026-11-24') continue;
      m.set(r.bank, (m.get(r.bank) ?? 0) + r.cents);
    }
    m.set(SEED_INSTALLMENT_BANK, (m.get(SEED_INSTALLMENT_BANK) ?? 0) + SEGURO);
    return m;
  }

  it('Sandro, novembro: só despesas pessoais por banco (total = gasto pessoal do mês), maior primeiro', async () => {
    const res = await get(w.sandro, { month: '2026-11' });
    expect(res.statusCode).toBe(200);
    const r = spendingByBankSchema.parse(res.json());
    expect(r).toMatchObject({
      context: 'personal',
      householdId: null,
      month: '2026-11',
      period: { from: '2026-11-01', to: '2026-11-24' },
      isPartialMonth: true,
      monthStatus: 'current',
      totalCents: 891_347,
    });
    expect(new Map(r.items.map((i) => [i.bank, i.totalCents]))).toEqual(expectedSandroNov());
    const totals = r.items.map((i) => i.totalCents);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
    expect(r.items.reduce((s, i) => s + i.share, 0)).toBeCloseTo(1, 10);
    // O casal não entra (nem a metade do consolidado): nenhum bucket sem banco em novembro.
    expect(r.items.some((i) => i.bank === null)).toBe(false);
  });

  it('outubro (antigos, sem banco) vira o bucket bank: null; mês futuro só o já lançado', async () => {
    const oct = spendingByBankSchema.parse((await get(w.sandro, { month: '2026-10' })).json());
    expect(oct.items.map((i) => i.bank)).toEqual([null, SEED_INSTALLMENT_BANK]);
    expect(oct.items[0]?.totalCents).toBe(855_000 - SEGURO);
    const dec = spendingByBankSchema.parse((await get(w.sandro, { month: '2026-12' })).json());
    expect(dec.monthStatus).toBe('future');
    expect(dec.items).toEqual([
      { bank: SEED_INSTALLMENT_BANK, totalCents: SEGURO, count: 1, share: 1 },
    ]);
  });

  it('isolamento: Laura vê só os dela (sessão e token); Ana vazio; Sandro não muda com os da Laura', async () => {
    await post(w.laura, await personalBody(w.laura, { amountCents: 77_700, bank: 'nubank' }));
    const before = spendingByBankSchema.parse((await get(w.sandro, { month: '2026-11' })).json());
    expect(before.totalCents).toBe(891_347);

    const laura = spendingByBankSchema.parse((await get(w.laura, { month: '2026-11' })).json());
    expect(laura.totalCents).toBe(12_990 + 32_000 + 18_900 + 5_480 + 77_700);
    const { token } = await createToken(h, w.laura, ['read']);
    const byToken = spendingByBankSchema.parse((await get({ token }, { month: '2026-11' })).json());
    expect(byToken).toEqual(laura);

    const ana = spendingByBankSchema.parse((await get(w.ana)).json());
    expect(ana).toMatchObject({ totalCents: 0, items: [] });
  });

  it('context=household → 400 (o casal não tem banco), inclusive para membro e para outro casal', async () => {
    for (const [who, householdId] of [
      [w.sandro, w.casa],
      [w.ana, w.casa],
      [w.ana, w.ape],
    ] as const) {
      const res = await get(who, { context: 'household', householdId });
      expect(res.statusCode).toBe(400);
      expect(res.headers['content-type']).toContain('application/problem+json');
    }
    expect((await call(h.server, 'GET', '/api/dashboard/spending-by-bank')).statusCode).toBe(401);
  });
});

describe('MCP com banco (token pessoal)', () => {
  async function asUser(person: Person) {
    const { token } = await createToken(h, person, ['read', 'write']);
    const client = await mcpClient(h.server, token);
    open.push(client);
    return client;
  }

  it('add_transaction: pessoal exige banco; casal recusa banco; list_transactions filtra sem vazar', async () => {
    const sandro = await asUser(w.sandro);
    const noBank = await callTool(sandro, 'add_transaction', {
      type: 'expense',
      amount_cents: 4_500,
      category: 'ifood',
      description: 'iFood',
    });
    expect(noBank.isError).toBe(true);
    expect(noBank.text).toContain('Falta o banco');

    const coupleBank = await callTool(sandro, 'add_transaction', {
      type: 'expense',
      amount_cents: 8_000,
      category: 'Mercado',
      description: 'Mercado',
      context: 'household',
      bank: 'nubank',
    });
    expect(coupleBank.isError).toBe(true);
    expect(coupleBank.text).toContain('Lançamento do casal não tem banco');

    const added = await callTool(sandro, 'add_transaction', {
      type: 'expense',
      amount_cents: 4_500,
      category: 'ifood',
      description: 'iFood',
      bank: 'itau',
    });
    expect(added.isError, added.text).toBe(false);
    expect(added.text).toBe('Lançado: R$ 45,00 · Restaurantes e delivery · 24/11 · Pessoal · Itaú');

    const couple = await callTool(sandro, 'add_transaction', {
      type: 'expense',
      amount_cents: 8_000,
      category: 'Mercado',
      description: 'Mercado',
      context: 'household',
    });
    expect(couple.isError, couple.text).toBe(false);
    const { rows } = await h.owner.pool.query<{ bank: string | null }>(
      "select bank from transactions where household_id = $1 and description = 'Mercado'",
      [w.casa],
    );
    expect(rows).toEqual([{ bank: null }]);

    // Laura filtra por Itaú: não vê o iFood de Sandro.
    const laura = await asUser(w.laura);
    const lauraItau = await callTool(laura, 'list_transactions', {
      bank: 'itau',
      month: '2026-11',
    });
    expect(lauraItau.text).not.toContain('iFood');
    const sandroItau = await callTool(sandro, 'list_transactions', {
      bank: 'itau',
      month: '2026-11',
      search: 'iFood',
    });
    expect(sandroItau.text).toContain('· Itaú ·');
  });
});
