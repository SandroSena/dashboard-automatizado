/**
 * P4 do parecer da fase 7 (ADR 0025, "P4 — 2026-11-25"): variação da média por dia contra o mês
 * anterior **inteiro** (`GetDailyBreakdown.previousAverage`) e régua do mês no consolidado
 * (`GetConsolidatedPersonal.pace`). "Hoje" = 24/11/2026 (São Paulo). Se o mês anterior foi o 1º mês
 * de uso no contexto (nada lançado antes do dia 1 dele), não compara (decisão de 2026-11-25).
 */
import { consolidatedSchema } from '@repo/shared';
import { describe, expect, it } from 'vitest';
import type { AccessScope } from '../../src/application/access-scope.js';
import { GetConsolidatedPersonal } from '../../src/application/use-cases/dashboard/get-consolidated-personal.js';
import { GetDailyBreakdown } from '../../src/application/use-cases/dashboard/get-daily-breakdown.js';
import { RegisterSettlement } from '../../src/application/use-cases/households/register-settlement.js';
import { SeedDefaultCategories } from '../../src/application/use-cases/seed-default-categories.js';
import { CreateTransaction } from '../../src/application/use-cases/transactions/create-transaction.js';
import { Household } from '../../src/domain/household.js';
import { compareDailyAverage } from '../../src/domain/month-pace.js';
import { dailyBreakdownDto } from '../../src/interfaces/http/dto.js';
import { InMemoryStore } from '../support/in-memory.js';

const clock = { now: () => new Date('2026-11-24T15:00:00Z') };
const sandro: AccessScope = { userId: 'sandro', householdIds: ['casa'] };
const laura: AccessScope = { userId: 'laura', householdIds: ['casa'] };
const ana: AccessScope = { userId: 'ana', householdIds: [] };

async function setup() {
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
  for (const s of [sandro, laura, ana])
    await seed.execute(s, { kind: 'personal', ownerId: s.userId });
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
  const create = new CreateTransaction(store, { next: store.nextId });
  const personal = (
    scope: AccessScope,
    key: string,
    amountCents: number,
    occurredOn: string,
    type: 'expense' | 'income' = 'expense',
  ) =>
    create.execute(scope, {
      context: 'personal',
      type,
      amountCents,
      categoryId: cat(scope.userId, key),
      occurredOn,
      description: 'x',
      bank: 'nubank' as const,
    });
  const household = (scope: AccessScope, amountCents: number, occurredOn: string, paidBy: string) =>
    create.execute(scope, {
      context: 'household',
      householdId: 'casa',
      type: 'expense',
      amountCents,
      categoryId: cat('casa', 'groceries'),
      occurredOn,
      description: 'Mercado do casal',
      paidByUserId: paidBy,
    });
  const daily = (scope: AccessScope, input: Parameters<GetDailyBreakdown['execute']>[1]) =>
    new GetDailyBreakdown(store, clock).execute(scope, input);
  const consolidated = (scope: AccessScope, month?: string) =>
    new GetConsolidatedPersonal(store, clock).execute(scope, { month });
  return { store, personal, household, daily, consolidated };
}

describe('domínio: compareDailyAverage', () => {
  it('média do mês anterior inteiro e variação com 0,1 p.p.', () => {
    // nov até dia 24: 21.600 / 24 = 900; out inteiro: 31.000 / 31 = 1.000 → −10%.
    expect(
      compareDailyAverage({
        expenseCents: 21_600,
        elapsedDays: 24,
        previousExpenseCents: 31_000,
        previousDays: 31,
      }),
    ).toEqual({ averageDailyExpenseCents: 1_000, changeRatio: -0.1 });
    // (10.000/24) ÷ (10.000/31) − 1 = 0,29166… → 0,292; média anterior 322,58 → 323.
    expect(
      compareDailyAverage({
        expenseCents: 10_000,
        elapsedDays: 24,
        previousExpenseCents: 10_000,
        previousDays: 31,
      }),
    ).toEqual({ averageDailyExpenseCents: 323, changeRatio: 0.292 });
    // Mesma média: 0 (nunca −0).
    const same = compareDailyAverage({
      expenseCents: 2_400,
      elapsedDays: 24,
      previousExpenseCents: 3_100,
      previousDays: 31,
    });
    expect(Object.is(same?.changeRatio, 0)).toBe(true);
    // Sem gasto no mês atual: −100%.
    expect(
      compareDailyAverage({
        expenseCents: 0,
        elapsedDays: 24,
        previousExpenseCents: 3_100,
        previousDays: 31,
      })?.changeRatio,
    ).toBe(-1);
  });

  it('null sem média atual, sem despesa anterior ou média anterior que arredonda para zero', () => {
    const base = {
      expenseCents: 1_000,
      elapsedDays: 24,
      previousExpenseCents: 3_100,
      previousDays: 31,
    };
    expect(compareDailyAverage({ ...base, elapsedDays: 0 })).toBeNull();
    expect(compareDailyAverage({ ...base, previousExpenseCents: 0 })).toBeNull();
    expect(compareDailyAverage({ ...base, previousExpenseCents: 15 })).toBeNull(); // 0,48 → 0
    expect(compareDailyAverage({ ...base, previousExpenseCents: 16 })).toMatchObject({
      averageDailyExpenseCents: 1,
    });
  });
});

describe('GetDailyBreakdown.previousAverage', () => {
  it('1º mês (nada no mês anterior): null', async () => {
    const { personal, daily } = await setup();
    await personal(sandro, 'groceries', 10_000, '2026-11-10');
    const r = await daily(sandro, { context: 'personal' });
    expect(r.previousAverage).toBeNull();
    expect(dailyBreakdownDto(r).previousAverage).toBeNull();
  });

  it('mês anterior = 1º mês de uso (nada antes de 01/10): null, mesmo com despesa em outubro', async () => {
    const { personal, daily } = await setup();
    await personal(sandro, 'groceries', 31_000, '2026-10-01');
    await personal(sandro, 'groceries', 21_600, '2026-11-10');
    expect((await daily(sandro, { context: 'personal' })).previousAverage).toBeNull();
    // Uma receita em setembro já conta como uso: aí outubro é mês completo e compara.
    await personal(sandro, 'salary', 100_000, '2026-09-30', 'income');
    expect((await daily(sandro, { context: 'personal' })).previousAverage).toMatchObject({
      averageDailyExpenseCents: 1_000,
      changeRatio: -0.1,
    });
  });

  it('mês anterior só com receita (sem despesa): null', async () => {
    const { personal, daily } = await setup();
    await personal(sandro, 'groceries', 1_000, '2026-09-10'); // uso antes de outubro
    await personal(sandro, 'salary', 500_000, '2026-10-05', 'income');
    await personal(sandro, 'groceries', 10_000, '2026-11-10');
    expect((await daily(sandro, { context: 'personal' })).previousAverage).toBeNull();
  });

  it('mês corrente com histórico: base = mês anterior inteiro (não o mesmo período)', async () => {
    const { personal, daily } = await setup();
    await personal(sandro, 'groceries', 1_000, '2026-09-10'); // uso antes de outubro
    await personal(sandro, 'groceries', 6_000, '2026-10-02');
    // Depois do dia 24 de outubro: entra (mês inteiro), ao contrário do `change` do resumo.
    await personal(sandro, 'groceries', 25_000, '2026-10-30');
    await personal(sandro, 'salary', 900_000, '2026-10-05', 'income'); // receita não entra
    await personal(sandro, 'groceries', 21_600, '2026-11-10');
    await personal(sandro, 'groceries', 99_000, '2026-11-28'); // depois de hoje: não conta
    const r = await daily(sandro, { context: 'personal' });
    expect(r.averageDailyExpenseCents).toBe(900);
    expect(r.previousAverage).toMatchObject({ averageDailyExpenseCents: 1_000, changeRatio: -0.1 });
    expect(r.previousAverage?.month.toString()).toBe('2026-10');
    expect(dailyBreakdownDto(r).previousAverage).toEqual({
      month: '2026-10',
      averageDailyExpenseCents: 1_000,
      changeRatio: -0.1,
    });
  });

  it('mês passado: compara com o anterior a ele (set/2026, 30 dias)', async () => {
    const { personal, daily } = await setup();
    await personal(sandro, 'groceries', 1_000, '2026-08-31'); // uso antes de setembro
    await personal(sandro, 'groceries', 15_000, '2026-09-20'); // 500 por dia
    await personal(sandro, 'groceries', 31_000, '2026-10-15'); // 1.000 por dia
    const r = await daily(sandro, { context: 'personal', month: '2026-10' });
    expect(dailyBreakdownDto(r).previousAverage).toEqual({
      month: '2026-09',
      averageDailyExpenseCents: 500,
      changeRatio: 1,
    });
  });

  it('mês futuro: null (sem média atual), mesmo com histórico', async () => {
    const { personal, daily } = await setup();
    await personal(sandro, 'groceries', 30_000, '2026-11-10');
    await personal(sandro, 'shopping', 30_000, '2026-12-10');
    const r = await daily(sandro, { context: 'personal', month: '2026-12' });
    expect(r.averageDailyExpenseCents).toBeNull();
    expect(r.previousAverage).toBeNull();
  });

  it('casal: só despesas do casal; acertos e pessoais nunca entram; igual para os dois', async () => {
    const { store, personal, household, daily } = await setup();
    const settle = (settledOn: string) =>
      new RegisterSettlement(store, { next: store.nextId }).execute(laura, 'casa', {
        fromUserId: 'laura',
        toUserId: 'sandro',
        amountCents: 1_000,
        settledOn,
      });
    const query = { context: 'household' as const, householdId: 'casa' };
    await household(sandro, 40_000, '2026-10-03', 'sandro');
    // Acerto e pessoais em setembro não contam como uso do casal: outubro é o 1º mês → null.
    await settle('2026-09-15');
    await personal(sandro, 'groceries', 1_000, '2026-09-10');
    expect((await daily(sandro, query)).previousAverage).toBeNull();
    // Despesa do casal em setembro: agora compara (setembro não entra na conta de outubro).
    await household(laura, 5_000, '2026-09-20', 'laura');
    await household(laura, 22_000, '2026-10-28', 'laura'); // out: 62.000 / 31 = 2.000
    await household(sandro, 52_800, '2026-11-05', 'laura'); // nov: 52.800 / 24 = 2.200
    await personal(sandro, 'housing', 900_000, '2026-10-05');
    await personal(laura, 'housing', 700_000, '2026-10-06');
    await new RegisterSettlement(store, { next: store.nextId }).execute(laura, 'casa', {
      fromUserId: 'laura',
      toUserId: 'sandro',
      amountCents: 300_000,
      settledOn: '2026-10-20',
    });
    for (const scope of [sandro, laura]) {
      const r = await daily(scope, query);
      expect(dailyBreakdownDto(r).previousAverage).toEqual({
        month: '2026-10',
        averageDailyExpenseCents: 2_000,
        changeRatio: 0.1,
      });
    }
  });

  it('isolamento: pessoais da outra pessoa e despesas do casal não viram histórico pessoal', async () => {
    const { personal, household, daily } = await setup();
    // Uso antes de outubro só da Laura e do casal; o Sandro começou em outubro.
    await personal(laura, 'groceries', 1_000, '2026-09-10');
    await household(sandro, 1_000, '2026-09-11', 'sandro');
    await personal(laura, 'groceries', 31_000, '2026-10-10');
    await household(sandro, 31_000, '2026-10-11', 'sandro');
    await personal(sandro, 'groceries', 5_000, '2026-10-12');
    await personal(sandro, 'groceries', 2_400, '2026-11-10');
    // O histórico dos outros não faz de outubro um mês completo para o Sandro.
    expect((await daily(sandro, { context: 'personal' })).previousAverage).toBeNull();
    // A Laura vê só a dela: 2.400 / 24 = 100 vs 1.000 → −90%.
    await personal(laura, 'groceries', 2_400, '2026-11-10');
    expect((await daily(laura, { context: 'personal' })).previousAverage).toMatchObject({
      averageDailyExpenseCents: 1_000,
      changeRatio: -0.9,
    });
    // Ana (fora do casal) não enxerga nada de ninguém.
    expect((await daily(ana, { context: 'personal' })).previousAverage).toBeNull();
  });
});

describe('GetConsolidatedPersonal.pace (régua com a minha parte do casal)', () => {
  it('gasto = pessoais + parte do casal (centavo ímpar com quem pagou); receita = pessoais', async () => {
    const { personal, household, consolidated } = await setup();
    await personal(sandro, 'salary', 100_000, '2026-11-05', 'income');
    await personal(sandro, 'groceries', 50_000, '2026-11-06');
    await household(sandro, 60_001, '2026-11-07', 'laura'); // parte do Sandro: 30.000
    await personal(laura, 'salary', 900_000, '2026-11-05', 'income'); // nunca entra
    await personal(laura, 'groceries', 400_000, '2026-11-06'); // nunca entra
    const c = await consolidated(sandro);
    expect(c.totalExpenseCents).toBe(80_000);
    // 80% gasto, dia 24 de 30 = 80% → ok.
    expect(c.pace).toEqual({
      spentShare: 0.8,
      monthShare: 0.8,
      elapsedDays: 24,
      daysInMonth: 30,
      status: 'ok',
    });
    // Sandro paga 20.001: a parte dele é 10.001 → 90.001 / 100.000 > 85% → ahead.
    await household(sandro, 20_001, '2026-11-08', 'sandro');
    const ahead = await consolidated(sandro);
    expect(ahead.totalExpenseCents).toBe(90_001);
    expect(ahead.pace).toMatchObject({ spentShare: 0.90001, status: 'ahead' });
  });

  it('o pessoal sozinho ficaria ok; com a parte do casal passa a ahead', async () => {
    const { personal, household, consolidated } = await setup();
    await personal(laura, 'salary', 100_000, '2026-11-01', 'income');
    await personal(laura, 'groceries', 40_000, '2026-11-02');
    await household(laura, 120_000, '2026-11-03', 'sandro'); // parte da Laura: 60.000
    const c = await consolidated(laura);
    expect(c.pace).toMatchObject({ spentShare: 1, monthShare: 0.8, status: 'ahead' });
  });

  it('sem receita pessoal: spentShare null, none; mês passado e futuro: none', async () => {
    const { personal, household, consolidated } = await setup();
    await household(sandro, 10_000, '2026-11-03', 'sandro');
    expect((await consolidated(sandro)).pace).toMatchObject({ spentShare: null, status: 'none' });
    await personal(sandro, 'salary', 100_000, '2026-10-01', 'income');
    await personal(sandro, 'groceries', 90_000, '2026-10-02');
    expect((await consolidated(sandro, '2026-10')).pace).toMatchObject({
      spentShare: 0.9,
      monthShare: 1,
      elapsedDays: 31,
      status: 'none',
    });
    expect((await consolidated(sandro, '2026-12')).pace).toMatchObject({
      monthShare: 0,
      elapsedDays: 0,
      status: 'none',
    });
  });

  it('isolamento: fora do casal, só os próprios dados', async () => {
    const { personal, household, consolidated } = await setup();
    await household(sandro, 500_000, '2026-11-03', 'sandro');
    await personal(sandro, 'salary', 1_000_000, '2026-11-01', 'income');
    await personal(ana, 'salary', 100_000, '2026-11-01', 'income');
    await personal(ana, 'groceries', 10_000, '2026-11-02');
    const c = await consolidated(ana);
    expect(c.householdShareCents).toBe(0);
    expect(c.pace).toMatchObject({ spentShare: 0.1, status: 'ok' });
    expect(consolidatedSchema.shape.pace.parse(c.pace)).toEqual(c.pace);
  });
});
