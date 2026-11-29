/**
 * Fase 7 — o painel no mês em foco (ADR 0025): regras puras do domínio e casos de uso com
 * repositórios em memória (respeitam o scope como o RLS). "Hoje" = 24/11/2026 (terça, São Paulo).
 */
import { describe, expect, it } from 'vitest';
import type { AccessScope } from '../../src/application/access-scope.js';
import { GetDailyBreakdown } from '../../src/application/use-cases/dashboard/get-daily-breakdown.js';
import { GetMonthlySummary } from '../../src/application/use-cases/dashboard/get-monthly-summary.js';
import { RegisterSettlement } from '../../src/application/use-cases/households/register-settlement.js';
import { SeedDefaultCategories } from '../../src/application/use-cases/seed-default-categories.js';
import { CreateTransaction } from '../../src/application/use-cases/transactions/create-transaction.js';
import { CivilDate, YearMonth } from '../../src/domain/civil-date.js';
import { NotFoundError } from '../../src/domain/errors.js';
import { Household } from '../../src/domain/household.js';
import {
  calendarWeeks,
  elapsedDays,
  monthPace,
  projectMonthExpense,
  projectionAvailableFrom,
  roundDiv,
  weekStatus,
} from '../../src/domain/month-pace.js';
import { dailyBreakdownDto, monthlySummaryDto } from '../../src/interfaces/http/dto.js';
import { monthlySummarySchema } from '@repo/shared';
import { InMemoryStore } from '../support/in-memory.js';

const clock = { now: () => new Date('2026-11-24T15:00:00Z') };
const today = CivilDate.parse('2026-11-24');
const nov = YearMonth.parse('2026-11');
const sandro: AccessScope = { userId: 'sandro', householdIds: ['casa'] };
const laura: AccessScope = { userId: 'laura', householdIds: ['casa'] };
const ana: AccessScope = { userId: 'ana', householdIds: [] };

const weeksOf = (m: string) =>
  calendarWeeks(YearMonth.parse(m)).map((w) => `${w.from.day}-${w.to.day}`);

describe('domínio: semanas, ritmo e estimativa', () => {
  it('semanas do calendário (domingo a sábado) cortadas no mês', () => {
    // nov/2026 começa num domingo.
    expect(weeksOf('2026-11')).toEqual(['1-7', '8-14', '15-21', '22-28', '29-30']);
    // ago/2026 começa num sábado: 1ª semana de 1 dia, 6 semanas.
    expect(weeksOf('2026-08')).toEqual(['1-1', '2-8', '9-15', '16-22', '23-29', '30-31']);
    // fev/2026 (28 dias, começa no domingo): 4 semanas exatas.
    expect(weeksOf('2026-02')).toEqual(['1-7', '8-14', '15-21', '22-28']);
    const [w1, , , w4, w5] = calendarWeeks(nov);
    expect(w1 && weekStatus(w1, today)).toBe('past');
    expect(w4 && weekStatus(w4, today)).toBe('current');
    expect(w5 && weekStatus(w5, today)).toBe('future');
  });

  it('dias decorridos: corrente até hoje, passado inteiro, futuro zero', () => {
    expect(elapsedDays(nov, today)).toBe(24);
    expect(elapsedDays(YearMonth.parse('2026-10'), today)).toBe(31);
    expect(elapsedDays(YearMonth.parse('2026-12'), today)).toBe(0);
  });

  it('ritmo: ok, na frente do calendário (margem de 5 p.p.) e none', () => {
    // dia 24 de 30 = 80%.
    const at = (incomeCents: number, expenseCents: number, month = nov) =>
      monthPace({ month, today, incomeCents, expenseCents });
    expect(at(100_000, 52_000)).toMatchObject({
      spentShare: 0.52,
      monthShare: 0.8,
      elapsedDays: 24,
      daysInMonth: 30,
      status: 'ok',
    });
    expect(at(100_000, 85_000).status).toBe('ok'); // 85% = 80% + 5 p.p. (não passa)
    expect(at(100_000, 85_001).status).toBe('ahead');
    expect(at(100_000, 120_000).status).toBe('ahead');
    expect(at(0, 50_000)).toMatchObject({ spentShare: null, status: 'none' });
    const past = at(100_000, 74_000, YearMonth.parse('2026-10'));
    expect(past).toMatchObject({ spentShare: 0.74, monthShare: 1, status: 'none' });
    const future = at(100_000, 10_000, YearMonth.parse('2026-12'));
    expect(future).toMatchObject({ monthShare: 0, elapsedDays: 0, status: 'none' });
  });

  it('estimativa = média por dia × dias do mês, só no corrente, arredondada', () => {
    expect(roundDiv(5, 2)).toBe(3);
    expect(roundDiv(4, 3)).toBe(1);
    // 677.511 / 24 × 30 = 846.888,75 → 846.889
    expect(projectMonthExpense({ month: nov, today, expenseCents: 677_511 })).toEqual({
      expenseCents: 846_889,
      method: 'daily-average',
      basedOnDays: 24,
    });
    expect(
      projectMonthExpense({ month: YearMonth.parse('2026-10'), today, expenseCents: 1 }),
    ).toBeNull();
    // Só a partir do dia 5 do mês (dia do mês, não dia com lançamento).
    const day = (d: string) => CivilDate.parse(d);
    expect(
      projectMonthExpense({ month: nov, today: day('2026-11-04'), expenseCents: 40_000 }),
    ).toBeNull();
    expect(
      projectMonthExpense({ month: nov, today: day('2026-11-05'), expenseCents: 50_000 }),
    ).toEqual({ expenseCents: 300_000, method: 'daily-average', basedOnDays: 5 });
    expect(projectionAvailableFrom(nov, day('2026-11-01'))?.toString()).toBe('2026-11-05');
    expect(projectionAvailableFrom(nov, today)?.toString()).toBe('2026-11-05');
    expect(projectionAvailableFrom(YearMonth.parse('2026-10'), today)).toBeNull();
    expect(projectionAvailableFrom(YearMonth.parse('2026-12'), today)).toBeNull();
    expect(
      projectMonthExpense({ month: YearMonth.parse('2026-12'), today, expenseCents: 1 }),
    ).toBeNull();
  });
});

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
    extra: { type?: 'income'; description?: string } = {},
  ) =>
    create.execute(scope, {
      context: 'personal',
      type: extra.type ?? 'expense',
      amountCents,
      categoryId: cat(scope.userId, key),
      occurredOn,
      description: extra.description ?? 'x',
      bank: 'nubank' as const,
    });
  const household = (
    scope: AccessScope,
    amountCents: number,
    occurredOn: string,
    paidBy: string,
    description = 'Mercado do casal',
  ) =>
    create.execute(scope, {
      context: 'household',
      householdId: 'casa',
      type: 'expense',
      amountCents,
      categoryId: cat('casa', 'groceries'),
      occurredOn,
      description,
      paidByUserId: paidBy,
    });
  return { store, personal, household };
}

describe('GetDailyBreakdown', () => {
  it('pessoal no mês corrente: dias até hoje, semanas, dia que mais pesou, média e estimativa', async () => {
    const { store, personal, household } = await setup();
    await personal(sandro, 'salary', 1_300_000, '2026-11-05', { type: 'income' });
    await personal(sandro, 'housing', 240_000, '2026-11-05', { description: 'Aluguel' });
    await personal(sandro, 'groceries', 10_000, '2026-11-05', { description: 'Padaria' });
    await personal(sandro, 'transport', 5_000, '2026-11-23');
    await personal(sandro, 'groceries', 7_000, '2026-11-24');
    // Depois de hoje no mês corrente: não conta.
    await personal(sandro, 'groceries', 99_000, '2026-11-28');
    // Nunca entram no pessoal do Sandro: pessoais da Laura e despesas do casal.
    await personal(laura, 'housing', 500_000, '2026-11-10');
    await household(sandro, 800_000, '2026-11-12', 'sandro');

    const r = await new GetDailyBreakdown(store, clock).execute(sandro, { context: 'personal' });
    expect(r.month.toString()).toBe('2026-11');
    expect(r.monthStatus).toBe('current');
    expect(r.today.toString()).toBe('2026-11-24');
    expect(r.daysInMonth).toBe(30);
    expect(r.elapsedDays).toBe(24);
    expect(r.days).toHaveLength(24);
    expect(r.incomeCents).toBe(1_300_000);
    expect(r.expenseCents).toBe(262_000);
    const day5 = r.days[4];
    expect(day5).toMatchObject({ incomeCents: 1_300_000, expenseCents: 250_000, count: 3 });
    expect(day5?.cumulativeExpenseCents).toBe(250_000);
    expect(r.days.at(-1)?.cumulativeExpenseCents).toBe(262_000);
    expect(r.zeroExpenseDays).toBe(21);

    expect(
      r.weeks.map((w) => [w.index, w.from.day, w.to.day, w.status, w.incomeCents, w.expenseCents]),
    ).toEqual([
      [1, 1, 7, 'past', 1_300_000, 250_000],
      [2, 8, 14, 'past', 0, 0],
      [3, 15, 21, 'past', 0, 0],
      [4, 22, 28, 'current', 0, 12_000],
      [5, 29, 30, 'future', 0, 0],
    ]);

    expect(r.topDay?.date.toString()).toBe('2026-11-05');
    expect(r.topDay?.expenseCents).toBe(250_000);
    expect(r.topDay?.largestExpense).toMatchObject({
      description: 'Aluguel',
      amountCents: 240_000,
    });
    // 262.000 / 24 = 10.916,67 → 10.917; estimativa 262.000 × 30 / 24 = 327.500.
    expect(r.averageDailyExpenseCents).toBe(10_917);
    expect(r.projection).toEqual({
      expenseCents: 327_500,
      method: 'daily-average',
      basedOnDays: 24,
      exceedsIncome: false,
    });
    expect(r.members).toBeUndefined();

    // Ids em memória não são uuid: o formato completo é conferido na integração.
    const dto = dailyBreakdownDto(r);
    expect(dto.days[4]).toEqual({
      date: '2026-11-05',
      incomeCents: 1_300_000,
      expenseCents: 250_000,
      cumulativeExpenseCents: 250_000,
      count: 3,
    });
    expect(dto.weeks[3]).toMatchObject({ from: '2026-11-22', to: '2026-11-28' });
    expect(dto.topDay?.date).toBe('2026-11-05');
    expect(dto).not.toHaveProperty('members');
  });

  it('antes do dia 5: sem estimativa, mas diz quando ela aparece', async () => {
    const { store, personal } = await setup();
    await personal(sandro, 'groceries', 10_000, '2026-11-02');
    const early = { now: () => new Date('2026-11-04T15:00:00Z') };
    const r = await new GetDailyBreakdown(store, early).execute(sandro, { context: 'personal' });
    expect(r.elapsedDays).toBe(4);
    expect(r.projection).toBeNull();
    expect(r.averageDailyExpenseCents).toBe(2_500);
    expect(r.projectionAvailableFrom?.toString()).toBe('2026-11-05');
    expect(dailyBreakdownDto(r).projectionAvailableFrom).toBe('2026-11-05');
  });

  it('estimativa que passa do que entrou → exceedsIncome', async () => {
    const { store, personal } = await setup();
    await personal(sandro, 'salary', 100_000, '2026-11-01', { type: 'income' });
    await personal(sandro, 'housing', 90_000, '2026-11-02');
    const r = await new GetDailyBreakdown(store, clock).execute(sandro, { context: 'personal' });
    expect(r.projection?.exceedsIncome).toBe(true);
  });

  it('mês passado: inteiro, média sobre o mês todo e sem estimativa', async () => {
    const { store, personal } = await setup();
    await personal(sandro, 'groceries', 31_000, '2026-10-31');
    const r = await new GetDailyBreakdown(store, clock).execute(sandro, {
      context: 'personal',
      month: '2026-10',
    });
    expect(r.monthStatus).toBe('past');
    expect(r.days).toHaveLength(31);
    expect(r.elapsedDays).toBe(31);
    expect(r.averageDailyExpenseCents).toBe(1_000);
    expect(r.projection).toBeNull();
    expect(r.projectionAvailableFrom).toBeNull();
    expect(r.weeks.every((w) => w.status === 'past')).toBe(true);
  });

  it('mês futuro: só o já lançado, sem média nem estimativa', async () => {
    const { store, personal } = await setup();
    await personal(sandro, 'shopping', 30_000, '2026-12-10');
    const r = await new GetDailyBreakdown(store, clock).execute(sandro, {
      context: 'personal',
      month: '2026-12',
    });
    expect(r.monthStatus).toBe('future');
    expect(r.days).toHaveLength(31);
    expect(r.elapsedDays).toBe(0);
    expect(r.expenseCents).toBe(30_000);
    expect(r.averageDailyExpenseCents).toBeNull();
    expect(r.projection).toBeNull();
    expect(r.weeks.every((w) => w.status === 'future')).toBe(true);
    expect(r.topDay?.date.toString()).toBe('2026-12-10');
  });

  it('sem despesa: topDay null, todos os dias sem gasto, estimativa zero', async () => {
    const { store } = await setup();
    const r = await new GetDailyBreakdown(store, clock).execute(sandro, { context: 'personal' });
    expect(r.topDay).toBeNull();
    expect(r.zeroExpenseDays).toBe(24);
    expect(r.averageDailyExpenseCents).toBe(0);
    expect(r.projection?.expenseCents).toBe(0);
  });

  it('casal: só despesas do casal, quem pagou por semana, acertos fora; pessoais nunca', async () => {
    const { store, personal, household } = await setup();
    await household(sandro, 64_270, '2026-11-05', 'sandro', 'Pão de Açúcar');
    await household(laura, 8_840, '2026-11-20', 'laura', 'Pizza');
    await household(sandro, 9_200, '2026-11-22', 'sandro', 'Cinema');
    await household(sandro, 1_000, '2026-11-22', 'laura');
    // Pessoais (de qualquer um) e acertos não entram.
    await personal(sandro, 'housing', 240_000, '2026-11-05');
    await personal(laura, 'housing', 300_000, '2026-11-06');
    await new RegisterSettlement(store, { next: store.nextId }).execute(laura, 'casa', {
      fromUserId: 'laura',
      toUserId: 'sandro',
      amountCents: 5_000,
      settledOn: '2026-11-21',
    });

    for (const scope of [sandro, laura]) {
      const r = await new GetDailyBreakdown(store, clock).execute(scope, {
        context: 'household',
        householdId: 'casa',
      });
      expect(r.expenseCents).toBe(64_270 + 8_840 + 9_200 + 1_000);
      expect(r.incomeCents).toBe(0);
      expect(r.topDay).toMatchObject({ expenseCents: 64_270 });
      expect(r.topDay?.largestExpense?.description).toBe('Pão de Açúcar');
      expect(r.projection?.exceedsIncome).toBeNull();
      expect(r.members).toEqual([
        {
          userId: 'sandro',
          weeks: [
            { index: 1, paidCents: 64_270 },
            { index: 2, paidCents: 0 },
            { index: 3, paidCents: 0 },
            { index: 4, paidCents: 9_200 },
            { index: 5, paidCents: 0 },
          ],
        },
        {
          userId: 'laura',
          weeks: [
            { index: 1, paidCents: 0 },
            { index: 2, paidCents: 0 },
            { index: 3, paidCents: 8_840 },
            { index: 4, paidCents: 1_000 },
            { index: 5, paidCents: 0 },
          ],
        },
      ]);
    }
  });

  it('casal fora do scope → 404 (não revela)', async () => {
    const { store } = await setup();
    await expect(
      new GetDailyBreakdown(store, clock).execute(ana, {
        context: 'household',
        householdId: 'casa',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('GetMonthlySummary (Fase 7): count, pace e mês anterior', () => {
  it('1º mês: previous.hasTransactions = false; count por tipo; pace do corrente', async () => {
    const { store, personal } = await setup();
    await personal(sandro, 'salary', 1_000_000, '2026-11-05', { type: 'income' });
    await personal(sandro, 'housing', 500_000, '2026-11-05');
    await personal(sandro, 'groceries', 20_000, '2026-11-20');
    const s = await new GetMonthlySummary(store, clock).execute(sandro, { context: 'personal' });
    expect(s).toMatchObject({ count: 3, incomeCount: 1, expenseCount: 2 });
    expect(s.previous).toMatchObject({ count: 0, hasTransactions: false });
    expect(s.pace).toMatchObject({
      spentShare: 0.52,
      monthShare: 0.8,
      elapsedDays: 24,
      status: 'ok',
    });
    const dto = monthlySummaryDto(s);
    expect(monthlySummarySchema.parse(dto)).toEqual(dto);
  });

  it('mês anterior com lançamento só depois do intervalo comparável → hasTransactions = true', async () => {
    const { store, personal } = await setup();
    await personal(sandro, 'groceries', 1_000, '2026-10-28');
    await personal(sandro, 'groceries', 2_000, '2026-11-02');
    const s = await new GetMonthlySummary(store, clock).execute(sandro, { context: 'personal' });
    expect(s.previous.period.end.toString()).toBe('2026-10-24');
    expect(s.previous.count).toBe(0);
    expect(s.previous.hasTransactions).toBe(true);
  });

  it('lançamento pessoal da outra pessoa não conta como histórico (privacidade)', async () => {
    const { store, personal } = await setup();
    await personal(laura, 'groceries', 1_000, '2026-10-10');
    const s = await new GetMonthlySummary(store, clock).execute(sandro, { context: 'personal' });
    expect(s.previous.hasTransactions).toBe(false);
  });

  it('casal: sem receita → pace none; mês passado → none', async () => {
    const { store, household } = await setup();
    await household(sandro, 10_000, '2026-11-03', 'laura');
    const s = await new GetMonthlySummary(store, clock).execute(laura, {
      context: 'household',
      householdId: 'casa',
    });
    expect(s.count).toBe(1);
    expect(s.pace).toMatchObject({ spentShare: null, status: 'none' });
    const past = await new GetMonthlySummary(store, clock).execute(sandro, {
      context: 'personal',
      month: '2026-10',
    });
    expect(past.pace).toMatchObject({ monthShare: 1, elapsedDays: 31, status: 'none' });
  });
});
