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
import { FORECAST_DETAILS_LIMIT as SHARED_DETAILS_LIMIT } from '@repo/shared';
import {
  FORECAST_DETAILS_LIMIT,
  GetRecurringForecastDetails,
} from '../../src/application/use-cases/dashboard/get-recurring-forecast-details.js';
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
  /** Parcelado pessoal: `installments` parcelas a partir de `occurredOn` (valor total). */
  const personalInstallments = (
    scope: AccessScope,
    amountCents: number,
    occurredOn: string,
    installments: number,
  ) =>
    createTx.execute(scope, {
      context: 'personal',
      type: 'expense',
      amountCents,
      categoryId: cat(scope.userId, 'shopping'),
      occurredOn,
      description: 'Geladeira',
      bank: 'nubank',
      paymentMethod: 'credit',
      installments,
    });
  const personalIncome = (scope: AccessScope, amountCents: number, occurredOn: string) =>
    createTx.execute(scope, {
      context: 'personal',
      type: 'income',
      amountCents,
      categoryId: cat(scope.userId, 'salary'),
      occurredOn,
      description: 'Salário',
      bank: 'itau',
    });
  const details = new GetRecurringForecastDetails(store, clock);
  const personal = (scope: AccessScope, month?: string) =>
    forecast.execute(scope, { context: 'personal', ...(month ? { month } : {}) });
  const household = (scope: AccessScope, month?: string) =>
    forecast.execute(scope, {
      context: 'household',
      householdId: 'casa',
      ...(month ? { month } : {}),
    });
  return {
    details,
    personalInstallments,
    personalIncome,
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
    await env.personalTx(sandro, 3_000, '2026-11-25'); // data futura: "ainda vai cair"
    await env.personalRec(sandro);
    const f = await env.personal(sandro);
    expect(f).toMatchObject({
      monthStatus: 'current',
      consolidated: false,
      recurringCents: 5_590,
      scheduledCents: 3_000,
      forecastCents: 8_590,
      spentSoFarCents: 12_000,
      projectedTotalCents: 20_590,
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
      recurringCents: 5_000,
      scheduledCents: 0,
      forecastCents: 5_000,
      spentSoFarCents: 1_501,
      projectedTotalCents: 6_501,
    });
    expect(byLaura.yourShare).toEqual({
      recurringCents: 5_001,
      scheduledCents: 0,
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

describe('Ainda vai cair: lançados com data futura no mês em andamento (revisão 2026-11-29)', () => {
  it('parcela do dia 20 vista no dia 10 entra; avulsa futura entra; salário futuro não', async () => {
    const env = await setup('2026-12-10');
    await env.personalRec(sandro, { dayOfMonth: 15 }); // Netflix 55,90 no dia 15
    await env.personalTx(sandro, 10_000, '2026-12-05'); // já passou
    await env.personalTx(sandro, 2_000, '2026-12-10'); // hoje: gasto até agora
    // 3 parcelas de 300,00 a partir de 20/11: a de 20/12 é futura no mês
    await env.personalInstallments(sandro, 90_000, '2026-11-20', 3);
    await env.personalTx(sandro, 4_500, '2026-12-28'); // avulsa futura
    await env.personalIncome(sandro, 500_000, '2026-12-20'); // receita futura: nunca
    await env.personalTx(sandro, 7_000, '2027-01-02'); // depois do mês: nunca
    const f = await env.personal(sandro);
    expect(f).toMatchObject({
      monthStatus: 'current',
      spentSoFarCents: 12_000,
      recurringCents: 5_590,
      scheduledCents: 30_000 + 4_500,
      forecastCents: 5_590 + 34_500,
      projectedTotalCents: 12_000 + 5_590 + 34_500,
    });
    // O resumo do painel continua contando só 1º..hoje (o previsto não entra em outro total).
    const s = await env.summary.execute(sandro, { context: 'personal' });
    expect(s.expenseCents).toBe(12_000);

    const d = await env.details.execute(sandro, { context: 'personal' });
    expect(d.spent).toMatchObject({ count: 2, totalCents: 12_000, truncated: false });
    expect(d.spent.items.map((i) => i.transaction.props.occurredOn.toString())).toEqual([
      '2026-12-05',
      '2026-12-10',
    ]);
    expect(d.scheduled).toMatchObject({ count: 2, totalCents: 34_500, yourShareCents: null });
    expect(
      d.scheduled.items.map((i) => [
        i.transaction.props.occurredOn.toString(),
        i.transaction.props.installment?.number ?? null,
        i.category.systemKey,
        i.yourShareCents,
      ]),
    ).toEqual([
      ['2026-12-20', 2, 'shopping', null],
      ['2026-12-28', null, 'groceries', null],
    ]);
    expect(d.recurring).toMatchObject({ count: 1, totalCents: 5_590, truncated: false });
    expect(d.recurring.items.map((i) => i.chargeOn.toString())).toEqual(['2026-12-15']);
    // Totais do topo = os do bloco.
    expect(d).toMatchObject({
      recurringCents: f.recurringCents,
      scheduledCents: f.scheduledCents,
      forecastCents: f.forecastCents,
      spentSoFarCents: f.spentSoFarCents,
      projectedTotalCents: f.projectedTotalCents,
    });
  });

  it('recorrente gerado entra no gasto com recurringId; parcela com installment', async () => {
    const env = await setup('2026-12-10');
    await env.personalRec(sandro, { dayOfMonth: 10 }); // cobrança hoje: gerada na criação
    await env.personalInstallments(sandro, 60_000, '2026-12-01', 2);
    const d = await env.details.execute(sandro, { context: 'personal' });
    expect(d.recurring.items).toEqual([]);
    expect(
      d.spent.items.map((i) => [
        i.transaction.props.description,
        Boolean(i.transaction.props.recurrence?.recurringId),
        i.transaction.props.installment?.number ?? null,
      ]),
    ).toEqual([
      ['Geladeira', false, 1],
      ['Netflix', true, null],
    ]);
  });

  it('último dia do mês: nada "com data futura"; mês futuro: tudo lançado é "Já lançado"', async () => {
    const env = await setup('2026-12-31');
    await env.personalTx(sandro, 1_000, '2026-12-31');
    await env.personalInstallments(sandro, 20_000, '2026-12-31', 2); // 31/12 e 31/01
    await env.personalTx(sandro, 3_000, '2027-01-20');
    await env.personalIncome(sandro, 100_000, '2027-01-05');
    const dec = await env.personal(sandro);
    expect(dec).toMatchObject({ scheduledCents: 0, spentSoFarCents: 11_000 });
    const jan = await env.personal(sandro, '2027-01');
    expect(jan).toMatchObject({
      monthStatus: 'future',
      scheduledCents: 0,
      recurringCents: 0,
      spentSoFarCents: 13_000,
      projectedTotalCents: 13_000,
    });
    const d = await env.details.execute(sandro, { context: 'personal', month: '2027-01' });
    expect(d.spent.count).toBe(2);
    expect(d.scheduled).toMatchObject({ count: 0, totalCents: 0, items: [] });
  });

  it('mês passado: como antes (sem previsto), listas só do gasto', async () => {
    const env = await setup('2026-12-10');
    await env.personalTx(sandro, 4_000, '2026-11-03');
    await env.personalTx(sandro, 1_000, '2026-11-30');
    const f = await env.details.execute(sandro, { context: 'personal', month: '2026-11' });
    expect(f).toMatchObject({
      monthStatus: 'past',
      recurringCents: 0,
      scheduledCents: 0,
      forecastCents: 0,
      spentSoFarCents: 5_000,
      projectedTotalCents: 5_000,
    });
    expect(f.spent.count).toBe(2);
    expect(f.scheduled.items).toEqual([]);
    expect(f.recurring.items).toEqual([]);
  });

  it('casal: lançado futuro ímpar pela metade de quem vê (centavo com quem pagou)', async () => {
    const env = await setup('2026-12-10');
    await env.householdTx(laura, 10_001, '2026-12-20'); // Laura pagou, data futura
    await env.householdTx(sandro, 3_001, '2026-12-05');
    await env.householdRec(sandro, { dayOfMonth: 28 }); // 100,01 pago por Sandro
    const bySandro = await env.household(sandro);
    const byLaura = await env.household(laura);
    for (const f of [bySandro, byLaura]) {
      expect(f).toMatchObject({
        recurringCents: 10_001,
        scheduledCents: 10_001,
        forecastCents: 20_002,
        spentSoFarCents: 3_001,
        projectedTotalCents: 23_003,
      });
    }
    expect(bySandro.yourShare).toEqual({
      recurringCents: 5_001,
      scheduledCents: 5_000,
      forecastCents: 10_001,
      spentSoFarCents: 1_501,
      projectedTotalCents: 11_502,
    });
    expect(byLaura.yourShare).toEqual({
      recurringCents: 5_000,
      scheduledCents: 5_001,
      forecastCents: 10_001,
      spentSoFarCents: 1_500,
      projectedTotalCents: 11_501,
    });
    const d = await env.details.execute(sandro, { context: 'household', householdId: 'casa' });
    expect(d.scheduled).toMatchObject({ count: 1, totalCents: 10_001, yourShareCents: 5_000 });
    expect(d.scheduled.items[0]?.yourShareCents).toBe(5_000);
    expect(d.scheduled.items[0]?.transaction.props.paidByUserId).toBe('laura');
    expect(d.spent).toMatchObject({ count: 1, totalCents: 3_001, yourShareCents: 1_501 });
    expect(d.recurring).toMatchObject({ count: 1, totalCents: 10_001, yourShareCents: 5_001 });
  });

  it('consolidado: pessoais inteiros + casal pela parte de quem vê; nunca o pessoal do outro', async () => {
    const env = await setup('2026-12-10');
    await env.personalTx(sandro, 3_000, '2026-12-20');
    await env.personalTx(sandro, 1_000, '2026-12-02');
    await env.householdTx(laura, 10_001, '2026-12-20');
    await env.householdTx(laura, 2_001, '2026-12-03');
    await env.personalTx(laura, 99_900, '2026-12-21'); // pessoal da Laura: nunca para o Sandro
    await env.personalTx(laura, 88_800, '2026-12-04');
    const input = { context: 'personal' as const, consolidated: true };
    const f = await env.forecast.execute(sandro, input);
    expect(f).toMatchObject({
      scheduledCents: 3_000 + 5_000,
      spentSoFarCents: 1_000 + 1_000,
      yourShare: null,
    });
    const c = await env.consolidated.execute(sandro, {});
    expect(f.spentSoFarCents).toBe(c.totalExpenseCents);
    const d = await env.details.execute(sandro, input);
    expect(d.scheduled).toMatchObject({ count: 2, totalCents: 8_000, yourShareCents: null });
    const scheduledRows = d.scheduled.items.map((i) => [
      i.transaction.context.kind,
      i.yourShareCents,
    ]);
    expect(scheduledRows).toHaveLength(2);
    expect(scheduledRows).toEqual(
      expect.arrayContaining([
        ['household', 5_000],
        ['personal', null],
      ]),
    );
    expect(d.spent).toMatchObject({ count: 2, totalCents: 2_000 });
    const all = [...d.spent.items, ...d.scheduled.items];
    expect(
      all.every(
        (i) =>
          i.transaction.context.kind === 'household' || i.transaction.context.ownerId === 'sandro',
      ),
    ).toBe(true);
    // Sem consolidado: só os pessoais.
    const p = await env.details.execute(sandro, { context: 'personal' });
    expect(p.scheduled).toMatchObject({ count: 1, totalCents: 3_000 });
    // Laura não vê nada pessoal do Sandro; Ana não vê o casal.
    const l = await env.details.execute(laura, { context: 'personal' });
    expect(l.scheduled.items.map((i) => i.transaction.props.amount.cents)).toEqual([99_900]);
    expect(l.spent.items.map((i) => i.transaction.props.amount.cents)).toEqual([88_800]);
    await expect(
      env.details.execute(ana, { context: 'household', householdId: 'casa' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      env.details.execute(sandro, {
        context: 'household',
        householdId: 'casa',
        consolidated: true,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    const a = await env.details.execute(ana, input);
    expect([a.spent.count, a.scheduled.count, a.recurring.count]).toEqual([0, 0, 0]);
  });

  it('acima do teto de linhas: lista cortada, contagem e total exatos', async () => {
    expect(FORECAST_DETAILS_LIMIT).toBe(SHARED_DETAILS_LIMIT);
    const env = await setup('2026-12-10');
    const n = FORECAST_DETAILS_LIMIT + 1;
    for (let i = 0; i < n; i++) await env.personalTx(sandro, 100, '2026-12-03');
    const d = await env.details.execute(sandro, { context: 'personal' });
    expect(d.spent).toMatchObject({ count: n, totalCents: n * 100, truncated: true });
    expect(d.spent.items).toHaveLength(FORECAST_DETAILS_LIMIT);
    expect(d.spentSoFarCents).toBe(n * 100);
  });
});

describe('receita recorrente fica fora do Previsto do mês (revisão 2026-12-01)', () => {
  it('pessoal, consolidado e detalhes: só despesas recorrentes', async () => {
    const env = await setup('2026-11-24');
    await env.personalRec(sandro);
    await env.personalRec(sandro, {
      type: 'income',
      description: 'Salário',
      amountCents: 600_000,
      categoryId: env.store.categories.find(
        (c) =>
          c.systemKey === 'salary' &&
          c.context.kind === 'personal' &&
          c.context.ownerId === 'sandro',
      )?.id,
      dayOfMonth: 27,
    });
    const f = await env.personal(sandro);
    expect(f.recurringCents).toBe(5_590);
    expect(f.items.map((i) => i.recurring.props.description)).toEqual(['Netflix']);
    const c = await env.forecast.execute(sandro, { context: 'personal', consolidated: true });
    expect(c.recurringCents).toBe(5_590);
    const det = await env.details.execute(sandro, { context: 'personal' });
    expect(det.recurring.items.every((i) => i.recurring.isExpense)).toBe(true);
    expect(det.recurring.totalCents).toBe(5_590);
    const next = await env.personal(sandro, '2026-12');
    expect(next.recurringCents).toBe(5_590);
  });
});
