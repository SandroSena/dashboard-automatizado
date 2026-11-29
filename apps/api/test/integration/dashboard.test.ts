/**
 * Resumos do dashboard contra os dados de exemplo do seed (set–nov/2026), com "hoje" fixo em
 * 24/11/2026. Os números batem com os mocks do design.
 */
import {
  budgetVsActualSchema,
  consolidatedSchema,
  householdBalanceSchema,
  monthlySeriesSchema,
  monthlySummarySchema,
  spendingByCategorySchema,
  spendingByMemberSchema,
  topExpensesSchema,
  upcomingInstallmentsResponseSchema,
} from '@repo/shared';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  NOV_24_CLOCK,
  call,
  categoryId,
  createHarness,
  createToken,
  createWorld,
  type World,
} from '../support/harness.js';

const h = createHarness({}, { clock: NOV_24_CLOCK });
let w: World;

beforeEach(async () => {
  await h.reset();
  w = await createWorld(h);
});
afterAll(() => h.close());

const get = (cookie: string, url: string, query: Record<string, string> = {}) =>
  call(h.server, 'GET', url, { cookie, query });

describe('GET /api/dashboard/summary', () => {
  it('Sandro, novembro (em andamento): gasto 891.347, recebido 1.248.000, saldo e poupança', async () => {
    const res = await get(w.sandro.cookie, '/api/dashboard/summary', { month: '2026-11' });
    expect(res.statusCode).toBe(200);
    const s = monthlySummarySchema.parse(res.json());
    expect(s).toMatchObject({
      context: 'personal',
      householdId: null,
      month: '2026-11',
      period: { from: '2026-11-01', to: '2026-11-24' },
      isPartialMonth: true,
      expenseCents: 891_347,
      incomeCents: 1_248_000,
      balanceCents: 356_653,
    });
    expect(s.savingsRate).toBeCloseTo(356_653 / 1_248_000, 10);
    // Mesmo intervalo de dias em outubro (1–24): sem lazer do dia 25 nem diversos do dia 28.
    expect(s.previous).toMatchObject({
      month: '2026-10',
      period: { from: '2026-10-01', to: '2026-10-24' },
      incomeCents: 1_300_000,
      expenseCents: 665_250,
    });
    expect(s.change.expenseCents).toBe(891_347 - 665_250);
    expect(s.change.expenseRatio).toBeCloseTo((891_347 - 665_250) / 665_250, 10);
  });

  it('mês padrão = mês corrente em São Paulo; mês fechado compara com o anterior inteiro', async () => {
    const current = monthlySummarySchema.parse(
      (await get(w.sandro.cookie, '/api/dashboard/summary')).json(),
    );
    expect(current.month).toBe('2026-11');
    const oct = monthlySummarySchema.parse(
      (await get(w.sandro.cookie, '/api/dashboard/summary', { month: '2026-10' })).json(),
    );
    expect(oct).toMatchObject({
      isPartialMonth: false,
      period: { from: '2026-10-01', to: '2026-10-31' },
      expenseCents: 855_000,
      previous: { month: '2026-09', expenseCents: 31_290, incomeCents: 0, savingsRate: null },
    });
    expect(oct.change.incomeRatio).toBeNull();
  });

  it('casal: só despesas do casal (sem receitas; taxa de poupança null)', async () => {
    const res = await get(w.laura.cookie, '/api/dashboard/summary', {
      context: 'household',
      householdId: w.casa,
      month: '2026-11',
    });
    const s = monthlySummarySchema.parse(res.json());
    expect(s).toMatchObject({
      context: 'household',
      householdId: w.casa,
      expenseCents: 154_950,
      incomeCents: 0,
      savingsRate: null,
    });
  });

  it('Laura vê só os pessoais dela: nada de Sandro entra no resumo dela', async () => {
    const s = monthlySummarySchema.parse(
      (await get(w.laura.cookie, '/api/dashboard/summary', { month: '2026-11' })).json(),
    );
    expect(s).toMatchObject({ expenseCents: 69_370, incomeCents: 950_000 });
  });
});

describe('demais resumos', () => {
  it('gastos por categoria: totais, share, cor e system_key', async () => {
    const r = spendingByCategorySchema.parse(
      (
        await get(w.sandro.cookie, '/api/dashboard/spending-by-category', { month: '2026-11' })
      ).json(),
    );
    expect(r.totalCents).toBe(891_347);
    const byKey = new Map(r.items.map((i) => [i.category.systemKey, i]));
    expect(byKey.get('housing')?.totalCents).toBe(285_000);
    expect(byKey.get('groceries')?.totalCents).toBe(134_218);
    expect(byKey.get('restaurants')?.totalCents).toBe(91_235);
    expect(byKey.get('transport')?.totalCents).toBe(78_490);
    expect(byKey.get('other')?.totalCents).toBe(159_574);
    expect(r.items[0]?.category.systemKey).toBe('housing');
    expect(r.items.reduce((s, i) => s + i.share, 0)).toBeCloseTo(1, 10);
    expect(byKey.get('housing')?.category.colorIndex).toBe(1);
  });

  it('evolução (12 meses) e fluxo de caixa (6 meses)', async () => {
    const evo = monthlySeriesSchema.parse(
      (await get(w.sandro.cookie, '/api/dashboard/evolution', { month: '2026-11' })).json(),
    );
    expect(evo.months).toHaveLength(12);
    expect(evo.months[0]?.month).toBe('2025-12');
    expect(evo.months.slice(-3).map((m) => [m.month, m.expenseCents, m.incomeCents])).toEqual([
      ['2026-09', 31_290, 0],
      ['2026-10', 855_000, 1_300_000],
      ['2026-11', 891_347, 1_248_000],
    ]);
    const flow = monthlySeriesSchema.parse(
      (await get(w.sandro.cookie, '/api/dashboard/cash-flow', { month: '2026-11' })).json(),
    );
    expect(flow.months.map((m) => m.month)).toEqual([
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
    ]);
    expect(flow.months.at(-1)?.balanceCents).toBe(356_653);
  });

  it('maiores despesas do mês', async () => {
    const r = topExpensesSchema.parse(
      (
        await get(w.sandro.cookie, '/api/dashboard/top-expenses', { month: '2026-11', limit: '3' })
      ).json(),
    );
    expect(r.items.map((t) => [t.description, t.amountCents])).toEqual([
      ['Aluguel', 240_000],
      ['Conserto do notebook', 64_574],
      ['Saque', 50_000],
    ]);
  });

  it('orçado × realizado: faixas ok / warning / over', async () => {
    const r = budgetVsActualSchema.parse(
      (await get(w.sandro.cookie, '/api/dashboard/budget-vs-actual', { month: '2026-11' })).json(),
    );
    const byKey = new Map(r.items.map((i) => [i.category.systemKey, i]));
    expect(byKey.get('restaurants')).toMatchObject({
      budgetCents: 70_000,
      spentCents: 91_235,
      remainingCents: -21_235,
      status: 'over',
    });
    expect(byKey.get('subscriptions')).toMatchObject({ spentCents: 28_960, status: 'warning' });
    expect(byKey.get('groceries')).toMatchObject({ spentCents: 134_218, status: 'warning' });
    expect(byKey.get('transport')).toMatchObject({ spentCents: 78_490, status: 'ok' });
    expect(r.totals).toEqual({
      budgetCents: 360_000,
      spentCents: 91_235 + 28_960 + 134_218 + 78_490,
    });
  });

  it('consolidado: pessoais + 50% do casal (centavo ímpar com quem pagou), por system_key', async () => {
    const r = consolidatedSchema.parse(
      (await get(w.sandro.cookie, '/api/dashboard/consolidated', { month: '2026-11' })).json(),
    );
    expect(r).toMatchObject({
      personalExpenseCents: 891_347,
      householdShareCents: 77_475,
      totalExpenseCents: 968_822,
      incomeCents: 1_248_000,
      balanceCents: 1_248_000 - 968_822,
      households: [{ householdId: w.casa, householdName: 'Casa', shareCents: 77_475 }],
    });
    const groceries = r.items.find((i) => i.key === 'groceries');
    expect(groceries).toMatchObject({
      personalCents: 134_218,
      householdShareCents: 35_835,
      totalCents: 170_053,
      origin: 'shared_key',
      name: 'Mercado',
    });
    // "Contas da casa" só existe no casal para Sandro (sem gasto pessoal).
    expect(r.items.find((i) => i.key === 'utilities')).toMatchObject({
      personalCents: 0,
      householdShareCents: 14_450 + 6_495 + 6_750,
    });
  });

  it('consolidado de Laura: pessoais dela + parte dela; nada pessoal de Sandro', async () => {
    const r = consolidatedSchema.parse(
      (await get(w.laura.cookie, '/api/dashboard/consolidated', { month: '2026-11' })).json(),
    );
    expect(r.personalExpenseCents).toBe(69_370);
    expect(r.householdShareCents).toBe(154_950 - 77_475);
    expect(r.items.find((i) => i.key === 'housing')).toBeUndefined();
  });
});

describe('casal: saldo e gastos por pessoa', () => {
  it('Laura deve R$ 612,35 para Sandro — do ponto de vista de cada um', async () => {
    const asSandro = householdBalanceSchema.parse(
      (await get(w.sandro.cookie, `/api/households/${w.casa}/balance`)).json(),
    );
    expect(asSandro).toMatchObject({
      status: 'owed',
      debtorUserId: w.laura.id,
      creditorUserId: w.sandro.id,
      amountCents: 61_235,
      viewerRole: 'creditor',
      since: null,
    });
    const sandroRow = asSandro.members.find((m) => m.userId === w.sandro.id);
    expect(sandroRow).toMatchObject({
      paidCents: 158_710,
      settlementsReceivedCents: 10_000,
      netCents: 61_235,
      joinOrder: 1,
      former: false,
    });
    const asLaura = householdBalanceSchema.parse(
      (await get(w.laura.cookie, `/api/households/${w.casa}/balance`)).json(),
    );
    expect(asLaura.viewerRole).toBe('debtor');
    expect(asLaura.members.find((m) => m.isCurrentUser)?.netCents).toBe(-61_235);
  });

  it('gastos por pessoa (nov): só despesas do casal, por quem pagou', async () => {
    const r = spendingByMemberSchema.parse(
      (
        await get(w.laura.cookie, `/api/households/${w.casa}/spending-by-member`, {
          from: '2026-10',
          to: '2026-11',
        })
      ).json(),
    );
    expect(r.totalCents).toBe(154_950 + 20_000);
    const sandro = r.members.find((m) => m.userId === w.sandro.id);
    expect(sandro).toMatchObject({ paidCents: 138_710 + 20_000, joinOrder: 1 });
    expect(r.members.find((m) => m.userId === w.laura.id)?.paidCents).toBe(16_240);
    expect(r.byMonth.map((m) => [m.month, m.totalCents])).toEqual([
      ['2026-10', 20_000],
      ['2026-11', 154_950],
    ]);
    expect(r.byCategory[0]?.category.systemKey).toBe('groceries');
  });

  it('acerto não é gasto: não muda totais nem gastos por pessoa, só o saldo', async () => {
    const before = spendingByMemberSchema.parse(
      (await get(w.sandro.cookie, `/api/households/${w.casa}/spending-by-member`)).json(),
    );
    const res = await call(h.server, 'POST', `/api/households/${w.casa}/settlements`, {
      cookie: w.laura.cookie,
      body: {
        fromUserId: w.laura.id,
        toUserId: w.sandro.id,
        amountCents: 61_235,
        settledOn: '2026-11-24',
      },
    });
    expect(res.statusCode).toBe(201);
    const after = spendingByMemberSchema.parse(
      (await get(w.sandro.cookie, `/api/households/${w.casa}/spending-by-member`)).json(),
    );
    expect(after.totalCents).toBe(before.totalCents);
    const summary = monthlySummarySchema.parse(
      (
        await get(w.sandro.cookie, '/api/dashboard/summary', {
          context: 'household',
          householdId: w.casa,
        })
      ).json(),
    );
    expect(summary.expenseCents).toBe(154_950);
    const balance = householdBalanceSchema.parse(
      (await get(w.sandro.cookie, `/api/households/${w.casa}/balance`)).json(),
    );
    expect(balance).toMatchObject({ status: 'settled', amountCents: 0, viewerRole: 'none' });
  });
});

describe('GET /api/dashboard/upcoming-installments', () => {
  const upcoming = async (cookie: string, query: Record<string, string> = {}) => {
    const res = await get(cookie, '/api/dashboard/upcoming-installments', query);
    expect(res.statusCode).toBe(200);
    return upcomingInstallmentsResponseSchema.parse(res.json());
  };

  it('Sandro: seguro do carro 4/10…10/10 (depois de hoje); 6 itens, 7 meses, total das 7', async () => {
    const r = await upcoming(w.sandro.cookie);
    expect(r).toMatchObject({ context: 'personal', householdId: null, totalCents: 7 * 31_290 });
    expect(r.items).toHaveLength(6);
    expect(r.items.map((i) => [i.date, i.installment.number, i.amountCents])).toEqual([
      ['2026-12-08', 4, 31_290],
      ['2027-01-08', 5, 31_290],
      ['2027-02-08', 6, 31_290],
      ['2027-03-08', 7, 31_290],
      ['2027-04-08', 8, 31_290],
      ['2027-05-08', 9, 31_290],
    ]);
    expect(r.items[0]).toMatchObject({
      description: 'Seguro do carro (4/10)',
      installment: { number: 4, total: 10 },
      categoryId: await categoryId(h, { ownerId: w.sandro.id }, 'transport'),
    });
    expect(r.months.map((m) => [m.month, m.totalCents])).toEqual([
      ['2026-12', 31_290],
      ['2027-01', 31_290],
      ['2027-02', 31_290],
      ['2027-03', 31_290],
      ['2027-04', 31_290],
      ['2027-05', 31_290],
      ['2027-06', 31_290],
    ]);
  });

  it('isolamento: parcela pessoal de Laura não aparece para Sandro (sessão e token); casal para os dois', async () => {
    // Laura: 3x a partir de hoje (a de hoje não conta) — pessoal.
    const personal = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.laura.cookie,
      body: {
        context: 'personal',
        type: 'expense',
        amountCents: 90_000,
        categoryId: await categoryId(h, { ownerId: w.laura.id }, 'shopping'),
        occurredOn: '2026-11-24',
        description: 'Celular',
        bank: 'nubank',
        installments: 3,
      },
    });
    expect(personal.statusCode).toBe(201);
    // Casal: geladeira em 2x, Laura pagou.
    const household = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.laura.cookie,
      body: {
        context: 'household',
        householdId: w.casa,
        type: 'expense',
        amountCents: 400_001,
        categoryId: await categoryId(h, { householdId: w.casa }, 'housing'),
        occurredOn: '2026-12-15',
        description: 'Geladeira',
        paidByUserId: w.laura.id,
        installments: 2,
      },
    });
    expect(household.statusCode).toBe(201);

    const laura = await upcoming(w.laura.cookie);
    expect(laura.totalCents).toBe(60_000);
    expect(laura.items.map((i) => [i.date, i.description])).toEqual([
      ['2026-12-24', 'Celular'],
      ['2027-01-24', 'Celular'],
    ]);

    const sandro = await upcoming(w.sandro.cookie);
    expect(sandro.totalCents).toBe(7 * 31_290);
    expect(sandro.items.some((i) => i.description === 'Celular')).toBe(false);
    const { token } = await createToken(h, w.sandro, ['read']);
    const byToken = await call(h.server, 'GET', '/api/dashboard/upcoming-installments', { token });
    expect(byToken.statusCode).toBe(200);
    expect(upcomingInstallmentsResponseSchema.parse(byToken.json()).totalCents).toBe(7 * 31_290);

    const hh = { context: 'household', householdId: w.casa };
    for (const person of [w.sandro, w.laura]) {
      const r = await upcoming(person.cookie, hh);
      expect(r).toMatchObject({ context: 'household', householdId: w.casa, totalCents: 400_001 });
      expect(r.months).toEqual([
        { month: '2026-12', totalCents: 200_001 },
        { month: '2027-01', totalCents: 200_000 },
      ]);
      expect(r.items.map((i) => i.description)).toEqual(['Geladeira', 'Geladeira']);
    }
    // Outro casal: 404 (não revela existência).
    const ana = await get(w.ana.cookie, '/api/dashboard/upcoming-installments', hh);
    expect(ana.statusCode).toBe(404);
    expect(ana.headers['content-type']).toContain('application/problem+json');
    // O casal de Ana não tem parcelas.
    expect(
      (await upcoming(w.ana.cookie, { context: 'household', householdId: w.ape })).items,
    ).toEqual([]);
  });

  it('sem sessão → 401; pessoal com householdId → 400', async () => {
    const anon = await call(h.server, 'GET', '/api/dashboard/upcoming-installments');
    expect(anon.statusCode).toBe(401);
    const bad = await get(w.sandro.cookie, '/api/dashboard/upcoming-installments', {
      context: 'personal',
      householdId: w.casa,
    });
    expect(bad.statusCode).toBe(400);
  });
});

describe('índices: agregações usam os índices parciais', () => {
  const plan = async (query: string, params: unknown[]): Promise<string> => {
    const client = await h.owner.pool.connect();
    try {
      await client.query('begin');
      await client.query('set local enable_seqscan = off');
      const { rows } = await client.query<{ 'QUERY PLAN': string }>(
        `explain (costs off) ${query}`,
        params,
      );
      await client.query('rollback');
      return rows.map((r) => r['QUERY PLAN']).join(' | ');
    } finally {
      client.release();
    }
  };

  it('resumo pessoal, por categoria, saldo do casal e busca', async () => {
    await h.owner.pool.query('analyze transactions');
    expect(
      await plan(
        `select sum(amount_cents) from transactions
         where owner_id = $1 and occurred_on between '2026-11-01' and '2026-11-24'`,
        [w.sandro.id],
      ),
    ).toMatch(/transactions_owner_(occurred|category_occurred)_idx/);
    expect(
      await plan(
        `select paid_by_user_id, sum(amount_cents) from transactions
         where household_id = $1 and occurred_on between '2026-11-01' and '2026-11-30'
         group by paid_by_user_id`,
        [w.casa],
      ),
    ).toMatch(/transactions_household_\w+_idx/);
    expect(
      await plan(
        `select to_char(occurred_on, 'YYYY-MM'), sum(amount_cents) from transactions
         where owner_id = $1 and type = 'expense' and installment_group_id is not null
           and occurred_on > '2026-11-24'
         group by 1 order by 1`,
        [w.sandro.id],
      ),
    ).toMatch(/transactions_owner_\w+_idx/);
    // Fase 7: série diária (GET /dashboard/daily) — por dia e pagador, nos dois contextos.
    for (const [column, id] of [
      ['owner_id', w.sandro.id],
      ['household_id', w.casa],
    ] as const) {
      expect(
        await plan(
          `select occurred_on, paid_by_user_id, sum(amount_cents) from transactions
           where ${column} = $1 and occurred_on between '2026-11-01' and '2026-11-24'
           group by occurred_on, paid_by_user_id order by occurred_on`,
          [id],
        ),
      ).toMatch(/transactions_(owner|household)_\w+_idx/);
    }
    expect(await plan(`select id from transactions where description ilike '%ifood%'`, [])).toMatch(
      /transactions_description_trgm_idx/,
    );
  });
});
