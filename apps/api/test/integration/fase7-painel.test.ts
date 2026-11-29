/**
 * Fase 7 — painel "mês em foco" (ADR 0025) contra o Postgres de teste com os dados de exemplo
 * do seed (set–nov/2026) e "hoje" = 24/11/2026: `GET /api/dashboard/daily`, campos novos do
 * resumo (`count`, `pace`, `previous.hasTransactions`) e `newWidgetIds` do layout. Inclui o
 * isolamento (pessoais nunca cruzam; casal alheio → 404; via sessão e token).
 */
import {
  dailyBreakdownSchema,
  dashboardLayoutResponseSchema,
  monthlySummarySchema,
  spendingByMemberSchema,
  type DailyBreakdownDto,
} from '@repo/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  NOV_24_CLOCK,
  call,
  createHarness,
  createToken,
  createWorld,
  type Person,
  type World,
} from '../support/harness.js';

const h = createHarness({}, { clock: NOV_24_CLOCK });
let w: World;

beforeAll(async () => {
  await h.reset();
  w = await createWorld(h);
});
afterAll(() => h.close());

const get = (person: Person, url: string, query: Record<string, string> = {}) =>
  call(h.server, 'GET', url, { cookie: person.cookie, query });

const daily = async (person: Person, query: Record<string, string> = {}) => {
  const res = await get(person, '/api/dashboard/daily', query);
  expect(res.statusCode).toBe(200);
  return dailyBreakdownSchema.parse(res.json());
};

const sumDays = (d: DailyBreakdownDto, key: 'incomeCents' | 'expenseCents') =>
  d.days.reduce((s, p) => s + p[key], 0);

describe('GET /api/dashboard/daily — pessoal', () => {
  it('Sandro, novembro em andamento: 24 dias, acumulado, semanas, média e estimativa', async () => {
    const d = await daily(w.sandro, { month: '2026-11' });
    expect(d).toMatchObject({
      context: 'personal',
      householdId: null,
      month: '2026-11',
      monthStatus: 'current',
      isPartialMonth: true,
      period: { from: '2026-11-01', to: '2026-11-24' },
      today: '2026-11-24',
      daysInMonth: 30,
      elapsedDays: 24,
      // Os mesmos totais do resumo (só pessoais dele).
      incomeCents: 1_248_000,
      expenseCents: 891_347,
    });
    expect(d.days).toHaveLength(24);
    expect(d.days[0]?.date).toBe('2026-11-01');
    expect(d.days.at(-1)?.date).toBe('2026-11-24');
    expect(sumDays(d, 'expenseCents')).toBe(891_347);
    expect(sumDays(d, 'incomeCents')).toBe(1_248_000);
    expect(d.days.at(-1)?.cumulativeExpenseCents).toBe(891_347);
    // Acumulado nunca desce.
    d.days.forEach((p, i) => {
      expect(p.cumulativeExpenseCents).toBe(
        (d.days[i - 1]?.cumulativeExpenseCents ?? 0) + p.expenseCents,
      );
    });
    expect(d.zeroExpenseDays).toBe(d.days.filter((p) => p.expenseCents === 0).length);

    expect(d.weeks.map((x) => [x.from, x.to, x.status])).toEqual([
      ['2026-11-01', '2026-11-07', 'past'],
      ['2026-11-08', '2026-11-14', 'past'],
      ['2026-11-15', '2026-11-21', 'past'],
      ['2026-11-22', '2026-11-28', 'current'],
      ['2026-11-29', '2026-11-30', 'future'],
    ]);
    expect(d.weeks.reduce((s, x) => s + x.expenseCents, 0)).toBe(891_347);
    expect(d.weeks[4]).toMatchObject({ incomeCents: 0, expenseCents: 0 });

    // 891.347 / 24 = 37.139,46 → 37.139; estimativa 891.347 × 30 / 24 = 1.114.183,75 → 1.114.184.
    expect(d.averageDailyExpenseCents).toBe(37_139);
    expect(d.projection).toEqual({
      expenseCents: 1_114_184,
      method: 'daily-average',
      basedOnDays: 24,
      exceedsIncome: false,
    });
    expect(d.projectionAvailableFrom).toBe('2026-11-05');
    expect(d.members).toBeUndefined();

    const top = d.topDay;
    expect(top).not.toBeNull();
    const max = Math.max(...d.days.map((p) => p.expenseCents));
    expect(top?.expenseCents).toBe(max);
    expect(top?.largestExpense?.amountCents).toBeLessThanOrEqual(max);
    // A maior despesa do dia é dele: Sandro a vê, Laura não (404).
    const txId = top?.largestExpense?.transactionId ?? '';
    expect((await get(w.sandro, `/api/transactions/${txId}`)).statusCode).toBe(200);
    expect((await get(w.laura, `/api/transactions/${txId}`)).statusCode).toBe(404);
  });

  it('mês fechado (outubro): 31 dias, sem estimativa; futuro: só o lançado', async () => {
    const oct = await daily(w.sandro, { month: '2026-10' });
    expect(oct).toMatchObject({ monthStatus: 'past', elapsedDays: 31, expenseCents: 855_000 });
    expect(oct.days).toHaveLength(31);
    expect(oct.projection).toBeNull();
    expect(oct.projectionAvailableFrom).toBeNull();
    expect(oct.averageDailyExpenseCents).toBe(Math.round(855_000 / 31));
    expect(oct.weeks.every((x) => x.status === 'past')).toBe(true);

    const dec = await daily(w.sandro, { month: '2026-12' });
    expect(dec).toMatchObject({ monthStatus: 'future', elapsedDays: 0 });
    expect(dec.projection).toBeNull();
    expect(dec.projectionAvailableFrom).toBeNull();
    expect(dec.averageDailyExpenseCents).toBeNull();
    expect(dec.weeks.every((x) => x.status === 'future')).toBe(true);
    const summary = monthlySummarySchema.parse(
      (await get(w.sandro, '/api/dashboard/summary', { month: '2026-12' })).json(),
    );
    expect(dec.expenseCents).toBe(summary.expenseCents);
  });

  it('privacidade: Laura vê só os pessoais dela; token read idem', async () => {
    const laura = await daily(w.laura, { month: '2026-11' });
    expect(laura).toMatchObject({ expenseCents: 69_370, incomeCents: 950_000 });
    const { token } = await createToken(h, w.laura, ['read']);
    const byToken = await call(h.server, 'GET', '/api/dashboard/daily', {
      token,
      query: { month: '2026-11' },
    });
    expect(dailyBreakdownSchema.parse(byToken.json())).toEqual(laura);
  });
});

describe('GET /api/dashboard/daily — casal', () => {
  it('só despesas do casal; quem pagou por semana bate com gastos por pessoa', async () => {
    const query = { context: 'household', householdId: w.casa, month: '2026-11' };
    const s = await daily(w.sandro, query);
    const l = await daily(w.laura, query);
    expect(l).toEqual(s);
    expect(s).toMatchObject({
      context: 'household',
      householdId: w.casa,
      incomeCents: 0,
      expenseCents: 154_950,
    });
    expect(sumDays(s, 'expenseCents')).toBe(154_950);
    expect(s.projection).toMatchObject({ expenseCents: 193_688, exceedsIncome: null });
    expect(s.averageDailyExpenseCents).toBe(6_456);

    const byMember = spendingByMemberSchema.parse(
      (
        await get(w.sandro, `/api/households/${w.casa}/spending-by-member`, {
          from: '2026-11',
          to: '2026-11',
        })
      ).json(),
    );
    const members = s.members ?? [];
    expect(members.map((m) => m.userId)).toEqual(byMember.members.map((m) => m.userId));
    for (const m of byMember.members) {
      const weeks = members.find((x) => x.userId === m.userId)?.weeks ?? [];
      expect(weeks).toHaveLength(5);
      expect(weeks.reduce((sum, x) => sum + x.paidCents, 0)).toBe(m.paidCents);
    }
    // Semana a semana, a soma dos membros = gasto do casal na semana.
    s.weeks.forEach((week) => {
      const paid = members.reduce(
        (sum, m) => sum + (m.weeks.find((x) => x.index === week.index)?.paidCents ?? 0),
        0,
      );
      expect(paid).toBe(week.expenseCents);
    });
  });

  it('acerto não é gasto: registrar um acerto não muda o daily do casal', async () => {
    const query = { context: 'household', householdId: w.casa, month: '2026-11' };
    const before = await daily(w.sandro, query);
    const settle = await call(h.server, 'POST', `/api/households/${w.casa}/settlements`, {
      cookie: w.laura.cookie,
      body: {
        fromUserId: w.laura.id,
        toUserId: w.sandro.id,
        amountCents: 10_000,
        settledOn: '2026-11-24',
      },
    });
    expect(settle.statusCode).toBe(201);
    expect(await daily(w.sandro, query)).toEqual(before);
  });

  it('casal alheio → 404 (sessão e token); sem sessão → 401', async () => {
    const query = { context: 'household', householdId: w.casa };
    expect((await get(w.ana, '/api/dashboard/daily', query)).statusCode).toBe(404);
    const { token } = await createToken(h, w.bruno, ['read']);
    expect((await call(h.server, 'GET', '/api/dashboard/daily', { token, query })).statusCode).toBe(
      404,
    );
    expect((await call(h.server, 'GET', '/api/dashboard/daily', {})).statusCode).toBe(401);
    // Ana no casal dela (vazio): tudo zerado, sem dia que mais pesou.
    const ape = await daily(w.ana, { context: 'household', householdId: w.ape });
    expect(ape).toMatchObject({ expenseCents: 0, topDay: null, zeroExpenseDays: 24 });
    expect(ape.members?.map((m) => m.userId).sort()).toEqual([w.ana.id, w.bruno.id].sort());
  });

  it('householdId no pessoal → 400', async () => {
    const res = await get(w.sandro, '/api/dashboard/daily', { householdId: w.casa });
    expect(res.statusCode).toBe(400);
  });
});

describe('GET /api/dashboard/summary — Fase 7', () => {
  it('count por tipo, pace do mês corrente e mês anterior com lançamentos', async () => {
    const s = monthlySummarySchema.parse(
      (await get(w.sandro, '/api/dashboard/summary', { month: '2026-11' })).json(),
    );
    const d = await daily(w.sandro, { month: '2026-11' });
    expect(s.count).toBe(d.days.reduce((sum, p) => sum + p.count, 0));
    expect(s.count).toBe(s.incomeCount + s.expenseCount);
    expect(s.incomeCount).toBeGreaterThan(0);
    expect(s.previous.hasTransactions).toBe(true);
    expect(s.pace).toMatchObject({ monthShare: 0.8, elapsedDays: 24, daysInMonth: 30 });
    expect(s.pace.spentShare).toBeCloseTo(891_347 / 1_248_000, 10);
    expect(s.pace.status).toBe('ok');
  });

  it('1º mês (setembro no seed) e conta sem lançamentos: previous.hasTransactions = false', async () => {
    const sep = monthlySummarySchema.parse(
      (await get(w.sandro, '/api/dashboard/summary', { month: '2026-09' })).json(),
    );
    expect(sep.previous).toMatchObject({ month: '2026-08', count: 0, hasTransactions: false });
    expect(sep.pace.status).toBe('none');
    const ana = monthlySummarySchema.parse((await get(w.ana, '/api/dashboard/summary')).json());
    expect(ana).toMatchObject({ count: 0, previous: { hasTransactions: false } });
    expect(ana.pace).toMatchObject({ spentShare: null, status: 'none' });
  });

  it('casal: pace none (sem receitas); count = nº de despesas do casal', async () => {
    const s = monthlySummarySchema.parse(
      (
        await get(w.laura, '/api/dashboard/summary', {
          context: 'household',
          householdId: w.casa,
          month: '2026-11',
        })
      ).json(),
    );
    expect(s.incomeCount).toBe(0);
    expect(s.count).toBe(s.expenseCount);
    expect(s.pace).toMatchObject({ spentShare: null, status: 'none' });
  });
});

describe('layout: blocos novos (newWidgetIds)', () => {
  const layoutOf = async (person: Person, query: Record<string, string> = {}) =>
    dashboardLayoutResponseSchema.parse((await get(person, '/api/dashboard/layout', query)).json());

  it('nunca salvo → nenhum novo; layout da Fase 5 → os 5 novos; salvar com eles → some', async () => {
    expect((await layoutOf(w.bruno)).newWidgetIds).toEqual([]);
    const fase5 = [
      'summary',
      'evolution',
      'spending-by-category',
      'cash-flow',
      'top-expenses',
      'budget-vs-actual',
      'upcoming-installments',
    ].map((id) => ({ id, visible: true }));
    const saved = await call(h.server, 'PUT', '/api/dashboard/layout', {
      cookie: w.bruno.cookie,
      body: { context: 'personal', layout: { version: 1, widgets: fase5 } },
    });
    expect(saved.statusCode).toBe(200);
    // Na ordem do catálogo (= layout padrão, revisto em 2026-11-29).
    const expected = [
      'month-pace',
      'recurring-forecast',
      'month-days',
      'recent-transactions',
      'spending-by-bank',
      'highlights',
    ];
    expect(dashboardLayoutResponseSchema.parse(saved.json()).newWidgetIds).toEqual(expected);
    expect((await layoutOf(w.bruno)).newWidgetIds).toEqual(expected);

    const all = [...fase5, ...expected.map((id) => ({ id, visible: true }))];
    const dismissed = await call(h.server, 'PUT', '/api/dashboard/layout', {
      cookie: w.bruno.cookie,
      body: { context: 'personal', layout: { version: 1, widgets: all } },
    });
    expect(dashboardLayoutResponseSchema.parse(dismissed.json()).newWidgetIds).toEqual([]);
    expect((await layoutOf(w.bruno)).newWidgetIds).toEqual([]);
  });

  it('casal: novos por pessoa (Bruno no Apê); casal alheio → 404', async () => {
    const query = { context: 'household', householdId: w.ape };
    const res = await call(h.server, 'PUT', '/api/dashboard/layout', {
      cookie: w.bruno.cookie,
      body: {
        ...query,
        layout: {
          version: 1,
          widgets: [
            'household-summary',
            'paid-by-month',
            'household-by-category',
            'recent-household-expenses',
            'settlements',
          ].map((id) => ({ id, visible: true })),
        },
      },
    });
    expect(dashboardLayoutResponseSchema.parse(res.json()).newWidgetIds).toEqual([
      'household-pace',
      'household-days',
      'household-recurring-forecast',
      'household-highlights',
    ]);
    // Ana (mesmo casal) não herda o layout dele.
    expect((await layoutOf(w.ana, query)).newWidgetIds).toEqual([]);
    expect((await get(w.sandro, '/api/dashboard/layout', query)).statusCode).toBe(404);
  });
});
