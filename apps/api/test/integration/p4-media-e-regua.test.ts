/**
 * P4 do parecer da fase 7 (ADR 0025, "P4 — 2026-11-25") contra o Postgres de teste (RLS ligado)
 * com os dados do seed (set–nov/2026) e "hoje" = 24/11/2026:
 * - `GET /api/dashboard/daily` → `previousAverage` (média do mês anterior **inteiro**);
 * - `GET /api/dashboard/consolidated` → `pace` (régua com a minha parte do casal).
 * Mês anterior que foi o 1º mês de uso no contexto (nada antes do dia 1 dele) → não compara.
 * No seed: pessoal do Sandro começa em set (nov compara com out); Laura e o casal começam em out
 * (nov → null). Inclui isolamento: lançamentos de outra pessoa / acertos não mudam nada.
 */
import {
  consolidatedSchema,
  dailyBreakdownSchema,
  monthlySummarySchema,
  type DailyBreakdownDto,
} from '@repo/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

const consolidated = async (person: Person, month = '2026-11') => {
  const res = await get(person, '/api/dashboard/consolidated', { month });
  expect(res.statusCode).toBe(200);
  return consolidatedSchema.parse(res.json());
};

/** Total de despesas do mês inteiro (mês passado → o resumo conta o mês todo). */
const wholeMonthExpense = async (person: Person, query: Record<string, string>) =>
  monthlySummarySchema.parse((await get(person, '/api/dashboard/summary', query)).json())
    .expenseCents;

/** A mesma conta do domínio, para conferir o HTTP. */
const expectedChange = (d: DailyBreakdownDto, prevExpense: number, prevDays: number) =>
  Math.round(
    ((d.expenseCents * prevDays - prevExpense * d.elapsedDays) / (prevExpense * d.elapsedDays)) *
      1000,
  ) / 1000;

const personalExpense = async (person: Person, amountCents: number, occurredOn: string) => {
  const res = await call(h.server, 'POST', '/api/transactions', {
    cookie: person.cookie,
    body: {
      context: 'personal',
      type: 'expense',
      amountCents,
      categoryId: await categoryId(h, { ownerId: person.id }, 'shopping'),
      occurredOn,
      description: 'Compra grande',
      bank: 'nubank',
    },
  });
  expect(res.statusCode).toBe(201);
};

describe('GET /api/dashboard/daily — previousAverage', () => {
  it('pessoal, novembro: média de outubro inteiro (÷ 31) e variação', async () => {
    const d = await daily(w.sandro, { month: '2026-11' });
    const oct = await wholeMonthExpense(w.sandro, { month: '2026-10' });
    expect(oct).toBe(855_000);
    // 855.000 / 31 = 27.580,6 → 27.581; (891.347/24) ÷ (855.000/31) − 1 = 0,3466 → 0,347.
    expect(d.previousAverage).toEqual({
      month: '2026-10',
      averageDailyExpenseCents: 27_581,
      changeRatio: 0.347,
    });
    expect(d.previousAverage?.changeRatio).toBe(expectedChange(d, oct, 31));
  });

  it('mês passado (outubro): setembro foi o 1º mês de uso → null; com uso em agosto, compara', async () => {
    // Seed: o pessoal do Sandro começa em setembro (1ª parcela do seguro).
    expect((await daily(w.sandro, { month: '2026-10' })).previousAverage).toBeNull();
    expect((await daily(w.sandro, { month: '2026-09' })).previousAverage).toBeNull();
    // Um lançamento em agosto faz de setembro um mês completo (não muda set/out/nov).
    await personalExpense(w.sandro, 1_000, '2026-08-20');
    const d = await daily(w.sandro, { month: '2026-10' });
    const sep = await wholeMonthExpense(w.sandro, { month: '2026-09' });
    expect(sep).toBeGreaterThan(0);
    expect(d.previousAverage).toEqual({
      month: '2026-09',
      averageDailyExpenseCents: Math.round(sep / 30),
      changeRatio: expectedChange(d, sep, 30),
    });
    // Agosto vira o 1º mês: setembro continua sem comparação.
    expect((await daily(w.sandro, { month: '2026-09' })).previousAverage).toBeNull();
  });

  it('mês futuro: null; conta sem lançamentos: null', async () => {
    expect((await daily(w.sandro, { month: '2026-12' })).previousAverage).toBeNull();
    expect((await daily(w.bruno, { month: '2026-11' })).previousAverage).toBeNull();
  });

  it('casal: outubro foi o 1º mês do casal → null; acerto não conta como uso; com despesa em setembro, compara', async () => {
    const query = { context: 'household', householdId: w.casa, month: '2026-11' };
    expect((await daily(w.sandro, query)).previousAverage).toBeNull();
    // Acerto antes de outubro não é lançamento do casal: continua null.
    const settle = await call(h.server, 'POST', `/api/households/${w.casa}/settlements`, {
      cookie: w.laura.cookie,
      body: {
        fromUserId: w.laura.id,
        toUserId: w.sandro.id,
        amountCents: 1_000,
        settledOn: '2026-09-15',
      },
    });
    expect(settle.statusCode).toBe(201);
    expect((await daily(w.sandro, query)).previousAverage).toBeNull();
    // Despesa pessoal antes de outubro também não conta para o casal.
    expect((await daily(w.laura, query)).previousAverage).toBeNull();

    const created = await call(h.server, 'POST', '/api/transactions', {
      cookie: w.laura.cookie,
      body: {
        context: 'household',
        householdId: w.casa,
        type: 'expense',
        amountCents: 3_000,
        categoryId: await categoryId(h, { householdId: w.casa }, 'groceries'),
        occurredOn: '2026-09-20',
        description: 'Feira',
        paidByUserId: w.laura.id,
      },
    });
    expect(created.statusCode).toBe(201);
    const s = await daily(w.sandro, query);
    expect(await daily(w.laura, query)).toEqual(s);
    const oct = await wholeMonthExpense(w.sandro, { ...query, month: '2026-10' });
    expect(oct).toBe(20_000);
    // 20.000 / 31 = 645,16 → 645; (154.950/24) ÷ (20.000/31) − 1 = 9,007.
    expect(s.previousAverage).toEqual({
      month: '2026-10',
      averageDailyExpenseCents: 645,
      changeRatio: 9.007,
    });
    expect(s.previousAverage?.changeRatio).toBe(expectedChange(s, oct, 31));
    // Casal vazio (Apê): nada com o que comparar.
    const ape = await daily(w.ana, { context: 'household', householdId: w.ape });
    expect(ape.previousAverage).toBeNull();
  });

  it('isolamento: lançamentos da Laura e acerto não mudam a média do Sandro nem a do casal', async () => {
    const casal = { context: 'household', householdId: w.casa, month: '2026-11' };
    const sandroBefore = await daily(w.sandro, { month: '2026-11' });
    const casalBefore = await daily(w.sandro, casal);
    // Laura (seed): começa em outubro (só receita) → null.
    expect((await daily(w.laura, { month: '2026-11' })).previousAverage).toBeNull();

    await personalExpense(w.laura, 6_000, '2026-09-10');
    await personalExpense(w.laura, 3_100_000, '2026-10-20');
    const settle = await call(h.server, 'POST', `/api/households/${w.casa}/settlements`, {
      cookie: w.laura.cookie,
      body: {
        fromUserId: w.laura.id,
        toUserId: w.sandro.id,
        amountCents: 5_000,
        settledOn: '2026-10-21',
      },
    });
    expect(settle.statusCode).toBe(201);

    expect((await daily(w.sandro, { month: '2026-11' })).previousAverage).toEqual(
      sandroBefore.previousAverage,
    );
    expect((await daily(w.sandro, casal)).previousAverage).toEqual(casalBefore.previousAverage);
    // Para a Laura passa a comparar (é dela: uso em setembro), e o token read vê o mesmo.
    const lauraAfter = await daily(w.laura, { month: '2026-11' });
    expect(lauraAfter.previousAverage).toMatchObject({
      month: '2026-10',
      averageDailyExpenseCents: 100_000, // 3.100.000 / 31
    });
    const { token } = await createToken(h, w.laura, ['read']);
    const byToken = await call(h.server, 'GET', '/api/dashboard/daily', {
      token,
      query: { month: '2026-11' },
    });
    expect(dailyBreakdownSchema.parse(byToken.json()).previousAverage).toEqual(
      lauraAfter.previousAverage,
    );
    // Casal alheio continua 404.
    expect((await get(w.bruno, '/api/dashboard/daily', casal)).statusCode).toBe(404);
  });
});

describe('GET /api/dashboard/consolidated — pace', () => {
  it('Sandro: gasto = pessoais + parte do casal; receita = pessoais; mesma régua do resumo', async () => {
    const c = await consolidated(w.sandro);
    expect(c.totalExpenseCents).toBe(968_822);
    expect(c.pace).toMatchObject({ monthShare: 0.8, elapsedDays: 24, daysInMonth: 30 });
    expect(c.pace.spentShare).toBeCloseTo(968_822 / 1_248_000, 10);
    // 77,6% ≤ 80% + 5 p.p. → ok.
    expect(c.pace.status).toBe('ok');
  });

  it('Laura: só a parte dela; mês passado e futuro → none', async () => {
    const c = await consolidated(w.laura);
    expect(c.pace.spentShare).toBeCloseTo(c.totalExpenseCents / c.incomeCents, 10);
    expect(c.pace.status).not.toBe('none');
    expect((await consolidated(w.laura, '2026-10')).pace).toMatchObject({
      monthShare: 1,
      status: 'none',
    });
    expect((await consolidated(w.laura, '2026-12')).pace).toMatchObject({
      monthShare: 0,
      elapsedDays: 0,
      status: 'none',
    });
  });

  it('isolamento: despesa pessoal da Laura não entra na régua do Sandro; sem receita → none', async () => {
    const before = await consolidated(w.sandro);
    await personalExpense(w.laura, 500_000, '2026-11-20');
    expect((await consolidated(w.sandro)).pace).toEqual(before.pace);
    // Bruno: sem receita pessoal → spentShare null, none (mesmo com casal).
    expect((await consolidated(w.bruno)).pace).toMatchObject({ spentShare: null, status: 'none' });
    // Token read do Sandro: mesmo resultado; sem sessão → 401.
    const { token } = await createToken(h, w.sandro, ['read']);
    const byToken = await call(h.server, 'GET', '/api/dashboard/consolidated', {
      token,
      query: { month: '2026-11' },
    });
    expect(consolidatedSchema.parse(byToken.json()).pace).toEqual(before.pace);
    expect((await call(h.server, 'GET', '/api/dashboard/consolidated', {})).statusCode).toBe(401);
  });
});
