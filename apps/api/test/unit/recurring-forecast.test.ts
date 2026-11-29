/**
 * "Previsto do mês" (ADR 0027, `GET /api/dashboard/recurring-forecast`) — domínio e caso de uso
 * com repositórios em memória: ainda não gerado (antes/depois da cobrança), cancelado, começa
 * depois, mês futuro, dia 31 em mês curto, casal ímpar visto por cada membro, consolidado,
 * mês passado, isolamento e "o previsto bate com o que a geração cria".
 */
import { describe, expect, it } from 'vitest';
import type { AccessScope } from '../../src/application/access-scope.js';
import type { Clock } from '../../src/application/ports/system.js';
import { GetConsolidatedPersonal } from '../../src/application/use-cases/dashboard/get-consolidated-personal.js';
import { GetMonthlySummary } from '../../src/application/use-cases/dashboard/get-monthly-summary.js';
import { GetRecurringForecast } from '../../src/application/use-cases/dashboard/get-recurring-forecast.js';
import { GenerateRecurringCharges } from '../../src/application/use-cases/maintenance/generate-recurring-charges.js';
import { CancelRecurringExpense } from '../../src/application/use-cases/recurring/cancel-recurring-expense.js';
import { CreateRecurringExpense } from '../../src/application/use-cases/recurring/create-recurring-expense.js';
import { SeedDefaultCategories } from '../../src/application/use-cases/seed-default-categories.js';
import { CreateTransaction } from '../../src/application/use-cases/transactions/create-transaction.js';
import { CivilDate, YearMonth } from '../../src/domain/civil-date.js';
import { NotFoundError, ValidationError } from '../../src/domain/errors.js';
import { Household } from '../../src/domain/household.js';
import { forecastCharges } from '../../src/domain/recurring-expense.js';
import { InMemoryStore } from '../support/in-memory.js';

const sandro: AccessScope = { userId: 'sandro', householdIds: ['casa'] };
const laura: AccessScope = { userId: 'laura', householdIds: ['casa'] };
const ana: AccessScope = { userId: 'ana', householdIds: [] };

/** Relógio mutável: `at('2026-11-24')` = meio-dia em São Paulo; `at(…, '05:00')` antes da rotina. */
function mutableClock(iso: string): Clock & { at(iso: string, time?: string): void } {
  let now = new Date(`${iso}T15:00:00Z`);
  return {
    now: () => now,
    at: (next, time = '12:00') => {
      now = new Date(`${next}T${time}:00-03:00`);
    },
  };
}

async function setup(today = '2026-11-24') {
  const store = new InMemoryStore();
  for (const [id, name] of [
    ['sandro', 'Sandro'],
    ['laura', 'Laura'],
    ['ana', 'Ana'],
  ] as const) {
    store.users.set(id, { id, email: `${id}@exemplo.com`, displayName: name });
  }
  store.households.set(
    'casa',
    Household.create({
      id: 'casa',
      name: 'Casa',
      ownerId: 'sandro',
      now: new Date('2026-08-01'),
    }).addMember('laura', new Date('2026-08-02')),
  );
  const seed = new SeedDefaultCategories(store);
  for (const s of [sandro, laura, ana]) {
    await seed.execute(s, { kind: 'personal', ownerId: s.userId });
  }
  await seed.execute(sandro, { kind: 'household', householdId: 'casa' });
  const cat = (owner: string, key: string) => {
    const c = store.categories.find(
      (x) =>
        x.systemKey === key &&
        (owner === 'casa'
          ? x.context.kind === 'household'
          : x.context.kind === 'personal' && x.context.ownerId === owner),
    );
    if (!c) throw new Error(key);
    return c.id;
  };
  const clock = mutableClock(today);
  const ids = { next: store.nextId };
  const createRecurring = new CreateRecurringExpense(store, ids, clock);
  const cancel = new CancelRecurringExpense(store, clock);
  const forecast = new GetRecurringForecast(store, clock);
  const summary = new GetMonthlySummary(store, clock);
  const consolidated = new GetConsolidatedPersonal(store, clock);
  const createTx = new CreateTransaction(store, ids);
  const scopes: Record<string, AccessScope> = { sandro, laura, ana };
  const job = new GenerateRecurringCharges(
    { listActiveUserIds: () => Promise.resolve(['sandro', 'laura', 'ana']) },
    (id) => Promise.resolve(scopes[id] ?? { userId: id, householdIds: [] }),
    store,
    ids,
    clock,
    { info: () => undefined },
  );
  const personalRec = (scope: AccessScope, extra: Record<string, unknown> = {}) =>
    createRecurring.execute(scope, {
      context: 'personal',
      description: 'Netflix',
      amountCents: 5_590,
      categoryId: cat(scope.userId, 'subscriptions'),
      bank: 'nubank',
      dayOfMonth: 26,
      ...extra,
    });
  const householdRec = (scope: AccessScope, extra: Record<string, unknown> = {}) =>
    createRecurring.execute(scope, {
      context: 'household',
      householdId: 'casa',
      description: 'Internet',
      amountCents: 10_001,
      categoryId: cat('casa', 'utilities'),
      dayOfMonth: 28,
      ...extra,
    });
  const personalTx = (scope: AccessScope, amountCents: number, occurredOn: string) =>
    createTx.execute(scope, {
      context: 'personal',
      type: 'expense',
      amountCents,
      categoryId: cat(scope.userId, 'groceries'),
      occurredOn,
      description: 'Mercado',
      bank: 'itau',
    });
  const householdTx = (scope: AccessScope, amountCents: number, occurredOn: string) =>
    createTx.execute(scope, {
      context: 'household',
      householdId: 'casa',
      type: 'expense',
      amountCents,
      categoryId: cat('casa', 'groceries'),
      occurredOn,
      description: 'Feira',
      paidByUserId: scope.userId,
    });
  const personal = (scope: AccessScope, month?: string) =>
    forecast.execute(scope, { context: 'personal', ...(month ? { month } : {}) });
  const household = (scope: AccessScope, month?: string) =>
    forecast.execute(scope, {
      context: 'household',
      householdId: 'casa',
      ...(month ? { month } : {}),
    });
  return {
    store,
    clock,
    cancel,
    forecast,
    summary,
    consolidated,
    job,
    personalRec,
    householdRec,
    personalTx,
    householdTx,
    personal,
    household,
  };
}

const dates = (f: { items: { chargeOn: CivilDate }[] }) =>
  f.items.map((i) => i.chargeOn.toString());

describe('forecastCharges (domínio)', () => {
  it('mês passado → nada; além de 24 meses → nada', async () => {
    const env = await setup();
    const { recurring } = await env.personalRec(sandro);
    const today = CivilDate.parse('2026-11-24');
    const opts = (month: string) => ({
      month: YearMonth.parse(month),
      today,
      viewerUserId: 'sandro',
    });
    expect(forecastCharges([recurring], opts('2026-10'))).toEqual([]);
    expect(forecastCharges([recurring], opts('2028-11')).map((c) => c.chargeOn.toString())).toEqual(
      ['2028-11-26'],
    );
    expect(forecastCharges([recurring], opts('2028-12'))).toEqual([]);
  });
});

describe('GetRecurringForecast — pessoal', () => {
  it('mês corrente antes da cobrança: aparece; totais = gasto até hoje + previsto', async () => {
    const env = await setup();
    await env.personalTx(sandro, 12_000, '2026-11-10');
    await env.personalTx(sandro, 3_000, '2026-11-25'); // futuro: fora do "até agora"
    await env.personalRec(sandro);
    const f = await env.personal(sandro);
    expect(f).toMatchObject({
      monthStatus: 'current',
      consolidated: false,
      forecastCents: 5_590,
      spentSoFarCents: 12_000,
      projectedTotalCents: 17_590,
      yourShare: null,
    });
    expect(f.items[0]).toMatchObject({ amountCents: 5_590, yourShareCents: null });
    expect(dates(f)).toEqual(['2026-11-26']);
    const s = await env.summary.execute(sandro, { context: 'personal' });
    expect(f.spentSoFarCents).toBe(s.expenseCents);
  });

  it('dia da cobrança antes das 06:00 ainda aparece; depois da rotina some e vira gasto', async () => {
    const env = await setup();
    await env.personalRec(sandro);
    env.clock.at('2026-11-26', '05:00');
    expect(dates(await env.personal(sandro))).toEqual(['2026-11-26']);
    expect((await env.personal(sandro)).spentSoFarCents).toBe(0);
    env.clock.at('2026-11-26', '06:00');
    await env.job.execute();
    const after = await env.personal(sandro);
    expect(after.items).toEqual([]);
    expect(after).toMatchObject({
      forecastCents: 0,
      spentSoFarCents: 5_590,
      projectedTotalCents: 5_590,
    });
  });

  it('cobrança de hoje gerada na criação não aparece; cancelado não aparece', async () => {
    const env = await setup();
    await env.personalRec(sandro, { dayOfMonth: 24 });
    const r = await env.personalRec(sandro, { description: 'Academia', dayOfMonth: 30 });
    expect(dates(await env.personal(sandro))).toEqual(['2026-11-30']);
    await env.cancel.execute(sandro, r.recurring.id);
    const f = await env.personal(sandro);
    expect(f.items).toEqual([]);
    expect(f.spentSoFarCents).toBe(5_590);
  });

  it('começa depois: fora do mês corrente, aparece no mês do início', async () => {
    const env = await setup();
    await env.personalRec(sandro, { startsOn: '2027-01-10', dayOfMonth: 5 });
    expect((await env.personal(sandro)).items).toEqual([]);
    expect((await env.personal(sandro, '2026-12')).items).toEqual([]);
    expect(dates(await env.personal(sandro, '2027-01'))).toEqual([]);
    expect(dates(await env.personal(sandro, '2027-02'))).toEqual(['2027-02-05']);
  });

  it('mês futuro: todas as cobranças do mês, por data; gasto = o já lançado; dia 31 → 28/02', async () => {
    const env = await setup();
    await env.personalRec(sandro, { description: 'Aluguel', dayOfMonth: 31, amountCents: 200_000 });
    await env.personalRec(sandro, { dayOfMonth: 2 });
    await env.personalTx(sandro, 7_000, '2027-02-14');
    const f = await env.personal(sandro, '2027-02');
    expect(f.monthStatus).toBe('future');
    expect(dates(f)).toEqual(['2027-02-02', '2027-02-28']);
    expect(f).toMatchObject({
      forecastCents: 205_590,
      spentSoFarCents: 7_000,
      projectedTotalCents: 212_590,
    });
    expect(dates(await env.personal(sandro, '2026-11'))).toEqual(['2026-11-30']);
  });

  it('mês passado: nada previsto, fim do mês = gasto real', async () => {
    const env = await setup();
    await env.personalRec(sandro);
    await env.personalTx(sandro, 4_000, '2026-10-03');
    const f = await env.personal(sandro, '2026-10');
    expect(f).toMatchObject({
      monthStatus: 'past',
      items: [],
      forecastCents: 0,
      spentSoFarCents: 4_000,
      projectedTotalCents: 4_000,
    });
  });

  it('o previsto bate com o que a geração cria (corrente e próximos meses)', async () => {
    const env = await setup();
    await env.personalRec(sandro, { dayOfMonth: 31 });
    await env.personalRec(sandro, { description: 'Academia', dayOfMonth: 25 });
    await env.householdRec(laura);
    const months = ['2026-11', '2026-12', '2027-01', '2027-02'];
    const expected = new Map<string, string[]>();
    for (const m of months) {
      const p = await env.personal(sandro, m);
      const h = await env.household(sandro, m);
      expected.set(m, [...dates(p), ...dates(h)].sort());
    }
    env.clock.at('2027-02-28', '07:00');
    await env.job.execute();
    for (const m of months) {
      const generated = env.store.transactions
        .filter((t) => t.props.recurrence && t.props.occurredOn.yearMonth.toString() === m)
        .map((t) => t.props.occurredOn.toString())
        .sort();
      expect([m, generated]).toEqual([m, expected.get(m)]);
    }
  });
});

describe('GetRecurringForecast — casal e consolidado', () => {
  it('valor ímpar: quem criou arca com o centavo; cada membro vê a sua parte', async () => {
    const env = await setup();
    await env.householdRec(laura); // 100,01 no dia 28, pago por Laura
    await env.householdTx(sandro, 3_001, '2026-11-20');
    const bySandro = await env.household(sandro);
    const byLaura = await env.household(laura);
    for (const f of [bySandro, byLaura]) {
      expect(f).toMatchObject({
        context: { kind: 'household', householdId: 'casa' },
        forecastCents: 10_001,
        spentSoFarCents: 3_001,
        projectedTotalCents: 13_002,
      });
    }
    expect(bySandro.items[0]?.yourShareCents).toBe(5_000);
    expect(byLaura.items[0]?.yourShareCents).toBe(5_001);
    expect(bySandro.yourShare).toEqual({
      forecastCents: 5_000,
      spentSoFarCents: 1_501,
      projectedTotalCents: 6_501,
    });
    expect(byLaura.yourShare).toEqual({
      forecastCents: 5_001,
      spentSoFarCents: 1_500,
      projectedTotalCents: 6_501,
    });
  });

  it('consolidado: pessoais inteiros + parte de quem vê do casal; gasto = o do consolidado', async () => {
    const env = await setup();
    await env.personalRec(sandro);
    await env.householdRec(laura);
    await env.personalRec(laura, { description: 'Spotify' }); // pessoal de Laura: nunca
    await env.personalTx(sandro, 10_000, '2026-11-12');
    await env.householdTx(sandro, 3_001, '2026-11-20');
    const f = await env.forecast.execute(sandro, { context: 'personal', consolidated: true });
    expect(f.items.map((i) => [i.recurring.props.description, i.yourShareCents])).toEqual([
      ['Netflix', null],
      ['Internet', 5_000],
    ]);
    const c = await env.consolidated.execute(sandro, {});
    expect(f).toMatchObject({
      consolidated: true,
      forecastCents: 5_590 + 5_000,
      spentSoFarCents: c.totalExpenseCents,
      projectedTotalCents: c.totalExpenseCents + 10_590,
      yourShare: null,
    });
    expect(c.totalExpenseCents).toBe(10_000 + 1_501);
    // Sem o consolidado, o casal não entra no pessoal.
    expect((await env.personal(sandro)).items.map((i) => i.recurring.props.description)).toEqual([
      'Netflix',
    ]);
  });

  it('consolidado no casal → 422; casal de fora → 404; outra pessoa não vê nada meu', async () => {
    const env = await setup();
    await env.personalRec(sandro);
    await env.householdRec(sandro);
    await expect(
      env.forecast.execute(sandro, {
        context: 'household',
        householdId: 'casa',
        consolidated: true,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(env.household(ana)).rejects.toBeInstanceOf(NotFoundError);
    expect((await env.personal(laura)).items).toEqual([]);
    expect((await env.personal(ana)).items).toEqual([]);
    const lauraConsolidated = await env.forecast.execute(laura, {
      context: 'personal',
      consolidated: true,
    });
    expect(lauraConsolidated.items.map((i) => i.recurring.props.description)).toEqual(['Internet']);
  });
});
