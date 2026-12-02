/**
 * Gastos recorrentes (ADR 0027) — domínio e casos de uso com repositórios em memória: datas de
 * cobrança (último dia do mês), sem retroativo, geração na criação, catch-up, cursor (apagar
 * gerado não regera), mudança de valor/dia, cancelamento, sair do casal, excluir conta,
 * categoria em uso e isolamento por scope.
 */
import { describe, expect, it } from 'vitest';
import type { AccessScope } from '../../src/application/access-scope.js';
import type { Clock } from '../../src/application/ports/system.js';
import { DeleteAccount } from '../../src/application/use-cases/account/delete-account.js';
import { DeleteCategory } from '../../src/application/use-cases/categories/delete-category.js';
import { CreateCategory } from '../../src/application/use-cases/categories/create-category.js';
import { LeaveHousehold } from '../../src/application/use-cases/households/leave-household.js';
import { GenerateRecurringCharges } from '../../src/application/use-cases/maintenance/generate-recurring-charges.js';
import { CancelRecurringExpense } from '../../src/application/use-cases/recurring/cancel-recurring-expense.js';
import { CreateRecurringExpense } from '../../src/application/use-cases/recurring/create-recurring-expense.js';
import { GetRecurringExpense } from '../../src/application/use-cases/recurring/get-recurring-expense.js';
import { ListRecurringExpenses } from '../../src/application/use-cases/recurring/list-recurring-expenses.js';
import { PreviewRecurringSchedule } from '../../src/application/use-cases/recurring/preview-recurring-schedule.js';
import { UpdateRecurringExpense } from '../../src/application/use-cases/recurring/update-recurring-expense.js';
import { SeedDefaultCategories } from '../../src/application/use-cases/seed-default-categories.js';
import { DeleteTransaction } from '../../src/application/use-cases/transactions/delete-transaction.js';
import { ListTransactions } from '../../src/application/use-cases/transactions/list-transactions.js';
import { UpdateTransaction } from '../../src/application/use-cases/transactions/update-transaction.js';
import { CivilDate, YearMonth } from '../../src/domain/civil-date.js';
import { ConflictError, NotFoundError, ValidationError } from '../../src/domain/errors.js';
import { Household } from '../../src/domain/household.js';
import {
  chargeDateIn,
  firstChargeOnOrAfter,
  RECURRING_HOUSEHOLD_INCOME_MESSAGE,
  RECURRING_TYPE_IMMUTABLE_MESSAGE,
  summarizeRecurring,
} from '../../src/domain/recurring-expense.js';
import { InMemoryStore } from '../support/in-memory.js';

const d = (iso: string) => CivilDate.parse(iso);
const sandro: AccessScope = { userId: 'sandro', householdIds: ['casa'] };
const laura: AccessScope = { userId: 'laura', householdIds: ['casa'] };
const ana: AccessScope = { userId: 'ana', householdIds: [] };

/** Relógio mutável: `at('2026-11-24')` = meio-dia em São Paulo. */
function mutableClock(iso: string): Clock & { at(iso: string): void } {
  let now = new Date(`${iso}T15:00:00Z`);
  return {
    now: () => now,
    at: (next) => {
      now = new Date(`${next}T15:00:00Z`);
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
  const create = new CreateRecurringExpense(store, ids, clock);
  const update = new UpdateRecurringExpense(store, ids, clock);
  const cancel = new CancelRecurringExpense(store, clock);
  const list = new ListRecurringExpenses(store, clock);
  const preview = new PreviewRecurringSchedule(store, clock);
  const get = new GetRecurringExpense(store);
  const scopes: Record<string, AccessScope> = { sandro, laura, ana };
  const job = new GenerateRecurringCharges(
    { listActiveUserIds: () => Promise.resolve(['sandro', 'laura', 'ana']) },
    (id) => Promise.resolve(scopes[id] ?? { userId: id, householdIds: [] }),
    store,
    ids,
    clock,
    { info: () => undefined },
  );
  const netflix = (scope: AccessScope = sandro, extra: Record<string, unknown> = {}) =>
    create.execute(scope, {
      context: 'personal',
      description: 'Netflix',
      amountCents: 5_590,
      categoryId: cat(scope.userId, 'subscriptions'),
      bank: 'nubank',
      paymentMethod: 'credit',
      dayOfMonth: 15,
      ...extra,
    });
  const aluguel = (scope: AccessScope = sandro, extra: Record<string, unknown> = {}) =>
    create.execute(scope, {
      context: 'household',
      householdId: 'casa',
      description: 'Aluguel',
      amountCents: 250_001,
      categoryId: cat('casa', 'housing'),
      dayOfMonth: 5,
      ...extra,
    });
  const generated = (recurringId: string) =>
    store.transactions
      .filter((t) => t.props.recurrence?.recurringId === recurringId)
      .map((t) => t.props.occurredOn.toString())
      .sort();
  return {
    store,
    cat,
    clock,
    create,
    update,
    cancel,
    list,
    preview,
    get,
    job,
    netflix,
    aluguel,
    generated,
  };
}

describe('datas de cobrança (domínio)', () => {
  it('dia inexistente no mês → último dia (fevereiro, meses de 30, bissexto)', () => {
    expect(chargeDateIn(YearMonth.parse('2027-02'), 31).toString()).toBe('2027-02-28');
    expect(chargeDateIn(YearMonth.parse('2028-02'), 30).toString()).toBe('2028-02-29');
    expect(chargeDateIn(YearMonth.parse('2026-11'), 31).toString()).toBe('2026-11-30');
    expect(chargeDateIn(YearMonth.parse('2026-12'), 31).toString()).toBe('2026-12-31');
  });

  it('primeira cobrança ≥ data: no mesmo mês se o dia ainda não passou, senão no próximo', () => {
    expect(firstChargeOnOrAfter(d('2026-11-24'), 24).toString()).toBe('2026-11-24');
    expect(firstChargeOnOrAfter(d('2026-11-24'), 25).toString()).toBe('2026-11-25');
    expect(firstChargeOnOrAfter(d('2026-11-24'), 10).toString()).toBe('2026-12-10');
    expect(firstChargeOnOrAfter(d('2027-02-01'), 31).toString()).toBe('2027-02-28');
  });
});

describe('CreateRecurringExpense', () => {
  it('pessoal: próxima cobrança no mês seguinte quando o dia já passou; nada gerado', async () => {
    const { netflix, store } = await setup();
    const r = await netflix();
    expect(r.recurring.props.nextChargeOn.toString()).toBe('2026-12-15');
    expect(r.recurring.upcomingCharges(3).map(String)).toEqual([
      '2026-12-15',
      '2027-01-15',
      '2027-02-15',
    ]);
    expect(r.generated).toHaveLength(0);
    expect(store.transactions).toHaveLength(0);
  });

  it('cobrança hoje → lançamento sai na criação, vinculado ao recorrente e ao mês', async () => {
    const { netflix, generated } = await setup();
    const r = await netflix(sandro, { dayOfMonth: 24 });
    expect(r.generated).toHaveLength(1);
    const t = r.generated[0]?.transaction;
    expect(t?.props).toMatchObject({
      type: 'expense',
      bank: 'nubank',
      paymentMethod: 'credit',
      paidByUserId: null,
      createdByUserId: 'sandro',
    });
    expect(t?.props.recurrence?.month.toString()).toBe('2026-11');
    expect(generated(r.recurring.id)).toEqual(['2026-11-24']);
    expect(r.recurring.props.nextChargeOn.toString()).toBe('2026-12-24');
    expect(r.recurring.props.generatedCount).toBe(1);
  });

  it('sem retroativo: início no passado não lança meses anteriores', async () => {
    const { netflix, generated } = await setup();
    const r = await netflix(sandro, { startsOn: '2026-01-01', dayOfMonth: 5 });
    expect(r.generated).toHaveLength(0);
    expect(generated(r.recurring.id)).toEqual([]);
    expect(r.recurring.props.nextChargeOn.toString()).toBe('2026-12-05');
    expect(r.recurring.props.startsOn.toString()).toBe('2026-01-01');
  });

  it('início no futuro: primeira cobrança a partir dele (dia 31 → fim de fevereiro)', async () => {
    const { netflix } = await setup();
    const r = await netflix(sandro, { startsOn: '2027-02-10', dayOfMonth: 31 });
    expect(r.recurring.upcomingCharges(3).map(String)).toEqual([
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
  });

  it('categoria de outro tipo → 422; banco no casal / sem banco no pessoal', async () => {
    const { netflix, aluguel, cat } = await setup();
    await expect(netflix(sandro, { categoryId: cat('sandro', 'salary') })).rejects.toThrow(
      /categoria de despesa/,
    );
    await expect(netflix(sandro, { type: 'income' })).rejects.toThrow(/categoria de receita/);
    await expect(aluguel(sandro, { bank: 'nubank' })).rejects.toThrow(/não tem banco/);
    await expect(netflix(sandro, { bank: undefined })).rejects.toThrow(/Informe o banco/);
    await expect(netflix(sandro, { dayOfMonth: 32 })).rejects.toBeInstanceOf(ValidationError);
    await expect(netflix(sandro, { startsOn: '2029-01-01' })).rejects.toThrow(/24 meses/);
  });

  it('casal: só membro; pago por quem criou; categoria de outro contexto recusada', async () => {
    const { aluguel, netflix, cat } = await setup('2026-11-05');
    await expect(aluguel(ana)).rejects.toBeInstanceOf(NotFoundError);
    const r = await aluguel(laura);
    expect(r.generated[0]?.transaction.props).toMatchObject({
      paidByUserId: 'laura',
      createdByUserId: 'laura',
      bank: null,
    });
    await expect(
      netflix(sandro, { categoryId: cat('laura', 'subscriptions') }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(aluguel(sandro, { categoryId: cat('sandro', 'housing') })).rejects.toThrow(
      /não pertence/,
    );
  });
});

describe('rotina diária (GenerateRecurringCharges)', () => {
  it('gera no dia, catch-up do que venceu e não duplica rodando 2×', async () => {
    const { netflix, aluguel, clock, job, generated } = await setup();
    const n = await netflix();
    const a = await aluguel();
    clock.at('2026-12-14');
    expect((await job.execute()).generated).toBe(1); // aluguel 05/12
    clock.at('2027-02-20'); // rotina parada desde dezembro
    const report = await job.execute();
    expect(report.generated).toBe(5);
    expect(generated(n.recurring.id)).toEqual(['2026-12-15', '2027-01-15', '2027-02-15']);
    expect(generated(a.recurring.id)).toEqual(['2026-12-05', '2027-01-05', '2027-02-05']);
    expect((await job.execute()).generated).toBe(0);
    expect(generated(n.recurring.id)).toHaveLength(3);
  });

  it('dia 31: fevereiro e meses de 30 no último dia; volta ao 31 depois', async () => {
    const { netflix, clock, job, generated } = await setup('2026-12-01');
    const r = await netflix(sandro, { dayOfMonth: 31 });
    clock.at('2027-05-01');
    await job.execute();
    expect(generated(r.recurring.id)).toEqual([
      '2026-12-31',
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
  });

  it('apagar ou mudar a data de um gerado não o faz voltar', async () => {
    const { netflix, clock, job, generated, store } = await setup();
    const r = await netflix();
    clock.at('2027-01-20');
    await job.execute();
    const [dec, jan] = store.transactions;
    await new DeleteTransaction(store).execute(sandro, dec?.id ?? '', 'this');
    await new UpdateTransaction(store).execute(sandro, jan?.id ?? '', { occurredOn: '2027-01-02' });
    await job.execute();
    clock.at('2027-01-31');
    await job.execute();
    expect(generated(r.recurring.id)).toEqual(['2027-01-02']);
    const view = await new GetRecurringExpense(store).execute(sandro, r.recurring.id);
    expect(view.recurring.props.generatedCount).toBe(2);
  });

  it('gerado editável um a um sem afetar o recorrente', async () => {
    const { netflix, clock, job, store, get } = await setup();
    const r = await netflix();
    clock.at('2026-12-15');
    await job.execute();
    const t = store.transactions[0];
    await new UpdateTransaction(store).execute(sandro, t?.id ?? '', { amountCents: 1 });
    expect((await get.execute(sandro, r.recurring.id)).recurring.props.amount.cents).toBe(5_590);
    expect(store.transactions[0]?.props.recurrence?.recurringId).toBe(r.recurring.id);
  });

  it('cancelado não gera mais; já gerados ficam', async () => {
    const { netflix, cancel, clock, job, generated } = await setup();
    const r = await netflix();
    clock.at('2026-12-16');
    await job.execute();
    const c = await cancel.execute(sandro, r.recurring.id);
    expect(c.recurring.isCanceled).toBe(true);
    const again = await cancel.execute(sandro, r.recurring.id);
    expect(again.recurring.props.canceledAt).toEqual(c.recurring.props.canceledAt);
    clock.at('2027-03-01');
    await job.execute();
    expect(generated(r.recurring.id)).toEqual(['2026-12-15']);
  });
});

describe('UpdateRecurringExpense', () => {
  it('novo valor vale para o mês ainda não gerado; os já gerados não mudam', async () => {
    const { netflix, update, clock, job, store } = await setup();
    const r = await netflix();
    clock.at('2026-12-10');
    await update.execute(sandro, r.recurring.id, { amountCents: 5_990 }); // antes de gerar dez
    clock.at('2026-12-15');
    await job.execute();
    clock.at('2026-12-20');
    await update.execute(sandro, r.recurring.id, { amountCents: 6_490 }); // depois de gerar dez
    clock.at('2027-01-15');
    await job.execute();
    expect(store.transactions.map((t) => [t.props.occurredOn.toString(), t.amount.cents])).toEqual([
      ['2026-12-15', 5_990],
      ['2027-01-15', 6_490],
    ]);
  });

  it('trocar o dia: no mês não cobrado; dia que já passou gera na hora; nunca cobra 2× o mês', async () => {
    const { netflix, update, clock, job, generated } = await setup('2026-12-01');
    const r = await netflix(sandro, { dayOfMonth: 20 });
    clock.at('2026-12-10');
    const moved = await update.execute(sandro, r.recurring.id, { dayOfMonth: 5 });
    expect(moved.generated.map((g) => g.transaction.props.occurredOn.toString())).toEqual([
      '2026-12-05',
    ]);
    const back = await update.execute(sandro, r.recurring.id, { dayOfMonth: 28 });
    expect(back.recurring.props.nextChargeOn.toString()).toBe('2027-01-28');
    await job.execute();
    expect(generated(r.recurring.id)).toEqual(['2026-12-05']);
  });

  it('trocar o dia antes da 1ª cobrança nunca volta antes da criação', async () => {
    const { netflix, update } = await setup('2026-11-20');
    const r = await netflix(sandro, { dayOfMonth: 25 });
    const u = await update.execute(sandro, r.recurring.id, { dayOfMonth: 10 });
    expect(u.generated).toHaveLength(0);
    expect(u.recurring.props.nextChargeOn.toString()).toBe('2026-12-10');
  });

  it('início só muda antes da 1ª cobrança; cancelado → 409; banco no casal → 422', async () => {
    const { netflix, aluguel, update, cancel, clock, job } = await setup();
    const r = await netflix();
    const moved = await update.execute(sandro, r.recurring.id, { startsOn: '2027-03-01' });
    expect(moved.recurring.props.nextChargeOn.toString()).toBe('2027-03-15');
    const back = await update.execute(sandro, r.recurring.id, { startsOn: '2026-11-01' });
    expect(back.recurring.props.nextChargeOn.toString()).toBe('2026-12-15');
    clock.at('2026-12-15');
    await job.execute();
    await expect(
      update.execute(sandro, r.recurring.id, { startsOn: '2027-01-01' }),
    ).rejects.toThrow(/primeiro lançamento/);
    const a = await aluguel();
    await expect(update.execute(sandro, a.recurring.id, { bank: 'itau' })).rejects.toThrow(
      /não tem banco/,
    );
    await cancel.execute(sandro, r.recurring.id);
    const err = await update
      .execute(sandro, r.recurring.id, { amountCents: 1 })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect((err as ConflictError).problemCode).toBe('recurring_canceled');
  });

  it('casal: qualquer membro ativo altera e cancela; o pago por continua quem criou', async () => {
    const { aluguel, update, cancel, clock, job, store } = await setup();
    const a = await aluguel(sandro);
    clock.at('2026-12-01');
    await update.execute(laura, a.recurring.id, { amountCents: 260_000, dayOfMonth: 1 });
    expect(store.transactions[0]?.props).toMatchObject({
      paidByUserId: 'sandro',
      createdByUserId: 'laura',
    });
    expect(store.transactions[0]?.amount.cents).toBe(260_000);
    await job.execute();
    expect(store.transactions).toHaveLength(1);
    await cancel.execute(laura, a.recurring.id);
  });
});

describe('isolamento e ciclo de vida', () => {
  it('pessoal alheio: não lista, não lê, não altera, não cancela (404)', async () => {
    const { netflix, list, get, update, cancel, aluguel } = await setup();
    const mine = await netflix(sandro);
    await aluguel(sandro);
    expect((await list.execute(laura, { context: 'personal', status: 'all' })).items).toHaveLength(
      0,
    );
    const lauraAll = await list.execute(laura, { context: 'all', status: 'all' });
    expect(lauraAll.items.map((v) => v.recurring.props.description)).toEqual(['Aluguel']);
    expect((await list.execute(ana, { context: 'all', status: 'all' })).items).toEqual([]);
    await expect(
      list.execute(ana, { context: 'household', householdId: 'casa', status: 'all' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    for (const s of [laura, ana]) {
      await expect(get.execute(s, mine.recurring.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(update.execute(s, mine.recurring.id, { amountCents: 1 })).rejects.toBeInstanceOf(
        NotFoundError,
      );
      await expect(cancel.execute(s, mine.recurring.id)).rejects.toBeInstanceOf(NotFoundError);
    }
  });

  it('sair do casal cancela os recorrentes do casal; os gerados ficam', async () => {
    const { aluguel, netflix, clock, job, store, list } = await setup('2026-12-05');
    const a = await aluguel(sandro);
    const n = await netflix(sandro);
    expect(a.generated).toHaveLength(1);
    // Zera o saldo (despesa 250.001 paga por Sandro → Laura deve 125.000).
    store.transactions = [];
    await new LeaveHousehold(store, clock).execute(laura, 'casa');
    const views = (await list.execute(sandro, { context: 'all', status: 'all' })).items;
    const byId = new Map(views.map((v) => [v.recurring.id, v.recurring.isCanceled]));
    expect(byId.get(a.recurring.id)).toBe(true);
    expect(byId.get(n.recurring.id)).toBe(false);
    clock.at('2027-01-10');
    await job.execute();
    expect(store.transactions.every((t) => t.props.context.kind === 'personal')).toBe(true);
  });

  it('excluir conta apaga os recorrentes pessoais', async () => {
    const { netflix, store } = await setup();
    await netflix(ana);
    await new DeleteAccount(store, { now: () => new Date() }).execute(ana, {
      confirmEmail: 'ana@exemplo.com',
    });
    expect(store.recurring).toHaveLength(0);
  });

  it('categoria usada por recorrente não pode ser excluída (409 category_has_recurring)', async () => {
    const { store, create } = await setup();
    const c = await new CreateCategory(store, { next: store.nextId }).execute(sandro, {
      context: 'personal',
      kind: 'expense',
      name: 'Streaming',
    });
    await create.execute(sandro, {
      context: 'personal',
      description: 'Max',
      amountCents: 3_490,
      categoryId: c.id,
      bank: 'itau',
      dayOfMonth: 3,
    });
    const err = await new DeleteCategory(store).execute(sandro, c.id).catch((e: unknown) => e);
    expect((err as ConflictError).problemCode).toBe('category_has_recurring');
  });
});

describe('resumo da lista (total mensal e "sua metade")', () => {
  it('só ativos já iniciados; metade por recorrente, ímpar com quem criou', async () => {
    const { netflix, aluguel, cancel, list } = await setup();
    const a = await aluguel(sandro); // 250.001, criado por Sandro
    const b = await aluguel(laura, { amountCents: 1_001, description: 'Faxina' }); // por Laura
    await aluguel(sandro, { amountCents: 9_999, description: 'Futuro', startsOn: '2026-12-01' });
    const c = await aluguel(sandro, { amountCents: 777, description: 'Cancelado' });
    await cancel.execute(sandro, c.recurring.id);
    await netflix(sandro);
    const casa = { context: 'household', householdId: 'casa', status: 'all' } as const;
    const bySandro = await list.execute(sandro, casa);
    const byLaura = await list.execute(laura, casa);
    expect(bySandro.summary.monthlyTotal.cents).toBe(251_002);
    expect(byLaura.summary.monthlyTotal.cents).toBe(251_002);
    // Sandro: 125.001 (paga o ímpar do aluguel) + 500 (Laura paga o ímpar da faxina).
    expect(bySandro.summary.yourShare?.cents).toBe(125_501);
    expect(byLaura.summary.yourShare?.cents).toBe(125_000 + 501);
    // A soma das metades fecha o total (nenhum centavo some nem duplica).
    expect((bySandro.summary.yourShare?.cents ?? 0) + (byLaura.summary.yourShare?.cents ?? 0)).toBe(
      251_002,
    );
    expect(a.recurring.paidByUserId).toBe('sandro');
    expect(b.recurring.paidByUserId).toBe('laura');

    const personal = await list.execute(sandro, { context: 'personal', status: 'active' });
    expect(personal.summary.yourShare).toBeNull();
    expect(personal.summary.monthlyTotal.cents).toBe(5_590);
    const all = await list.execute(sandro, { context: 'all', status: 'active' });
    expect(all.summary.yourShare).toBeNull();
    expect(all.summary.monthlyTotal.cents).toBe(5_590 + 251_002);
    // Pessoal de outra pessoa nunca entra no total (privacidade).
    const lauraAll = await list.execute(laura, { context: 'all', status: 'all' });
    expect(lauraAll.summary.monthlyTotal.cents).toBe(251_002);
    const canceledOnly = await list.execute(sandro, { ...casa, status: 'canceled' });
    expect(canceledOnly.summary.monthlyTotal.cents).toBe(0);
    expect(canceledOnly.summary.yourShare?.cents).toBe(0);
  });

  it('summarizeRecurring: lista vazia → zero no casal; fora do casal → null', () => {
    const today = d('2026-11-24');
    expect(
      summarizeRecurring([], { today, viewerUserId: 'x', householdView: true }).yourShare?.cents,
    ).toBe(0);
    expect(
      summarizeRecurring([], { today, viewerUserId: 'x', householdView: false }).yourShare,
    ).toBeNull();
  });
});

describe('prévia das datas (sem gravar)', () => {
  it('criação: ≥ max(início, hoje), mês curto → último dia, hoje sai ao salvar', async () => {
    const { preview, store } = await setup();
    const before = store.recurring.length;
    const p31 = await preview.execute(sandro, { dayOfMonth: 31 });
    expect(p31.nextOccurrences.map(String)).toEqual(['2026-11-30', '2026-12-31', '2027-01-31']);
    expect(p31.firstOccurrenceOn.toString()).toBe('2026-11-30');
    expect(p31.generatesOnSave).toBe(false);
    const today = await preview.execute(sandro, { dayOfMonth: 24 });
    expect(today.firstOccurrenceOn.toString()).toBe('2026-11-24');
    expect(today.generatesOnSave).toBe(true);
    const past = await preview.execute(sandro, { dayOfMonth: 10, startsOn: '2025-01-01' });
    expect(past.firstOccurrenceOn.toString()).toBe('2026-12-10');
    const future = await preview.execute(sandro, { dayOfMonth: 29, startsOn: '2027-02-01' });
    expect(future.nextOccurrences.map(String)).toEqual(['2027-02-28', '2027-03-29', '2027-04-29']);
    await expect(preview.execute(sandro, { dayOfMonth: 0 })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(
      preview.execute(sandro, { dayOfMonth: 5, startsOn: '2029-01-01' }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(store.recurring).toHaveLength(before);
    expect(store.transactions.filter((t) => t.props.recurrence)).toHaveLength(0);
  });

  it('igual ao que salvar produz (criação e edição pelo cursor)', async () => {
    const { preview, netflix, update, store } = await setup();
    const p = await preview.execute(sandro, { dayOfMonth: 15 });
    const r = await netflix(sandro);
    expect(r.recurring.upcomingCharges(3).map(String)).toEqual(p.nextOccurrences.map(String));
    // Edição: trocar para o dia 20 (dezembro ainda não cobrado). A prévia não grava.
    const before = JSON.stringify(store.recurring[0]?.props);
    const e = await preview.execute(sandro, { recurringId: r.recurring.id, dayOfMonth: 20 });
    expect(JSON.stringify(store.recurring[0]?.props)).toBe(before);
    expect(e.firstOccurrenceOn.toString()).toBe('2026-12-20');
    const saved = await update.execute(sandro, r.recurring.id, { dayOfMonth: 20 });
    expect(saved.recurring.upcomingCharges(3).map(String)).toEqual(e.nextOccurrences.map(String));
    // Sem dayOfMonth na edição = o dia atual.
    const same = await preview.execute(sandro, { recurringId: r.recurring.id });
    expect(same.firstOccurrenceOn.toString()).toBe('2026-12-20');
  });

  it('edição: dia que já passou no mês não cobrado vence ao salvar; isolamento; cancelado', async () => {
    const { preview, aluguel, cancel, netflix } = await setup();
    const a = await aluguel(sandro, { dayOfMonth: 28 }); // 1ª cobrança 28/11
    const p = await preview.execute(laura, { recurringId: a.recurring.id, dayOfMonth: 20 });
    // Mesma regra do PATCH: limite = max(início, criação) = 24/11 → 20/12.
    expect(p.firstOccurrenceOn.toString()).toBe('2026-12-20');
    expect(p.generatesOnSave).toBe(false);
    const mine = await netflix(sandro);
    for (const s of [laura, ana]) {
      await expect(
        preview.execute(s, { recurringId: mine.recurring.id, dayOfMonth: 3 }),
      ).rejects.toBeInstanceOf(NotFoundError);
    }
    await expect(
      preview.execute(ana, { recurringId: a.recurring.id, dayOfMonth: 3 }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await cancel.execute(sandro, a.recurring.id);
    const err = await preview
      .execute(sandro, { recurringId: a.recurring.id, dayOfMonth: 3 })
      .catch((x: unknown) => x);
    expect((err as ConflictError).problemCode).toBe('recurring_canceled');
  });
});

describe('ListTransactions: filtro recurringId', () => {
  it('só os gerados daquele recorrente; fora do scope → vazio', async () => {
    const { store, netflix, aluguel, clock, job } = await setup();
    const n = await netflix(sandro);
    const a = await aluguel(sandro);
    await netflix(sandro, { description: 'Max', dayOfMonth: 20 });
    clock.at('2027-01-25');
    await job.execute();
    const list = new ListTransactions(store);
    const page = (scope: AccessScope, recurringId: string) =>
      list.execute(scope, { context: 'all', recurringId, limit: 50 });
    const mine = await page(sandro, n.recurring.id);
    expect(mine.items.map((v) => v.transaction.props.occurredOn.toString())).toEqual([
      '2027-01-15',
      '2026-12-15',
    ]);
    expect(
      mine.items.every((v) => v.transaction.props.recurrence?.recurringId === n.recurring.id),
    ).toBe(true);
    // Pessoal alheio: nada (nem para quem divide o casal).
    expect((await page(laura, n.recurring.id)).items).toEqual([]);
    expect((await page(ana, a.recurring.id)).items).toEqual([]);
    // Casal: os dois membros veem os gerados do casal.
    expect((await page(laura, a.recurring.id)).items).toHaveLength(2);
  });
});

describe('receita recorrente (revisão 2026-12-01: só pessoal)', () => {
  const salario = (
    create: Awaited<ReturnType<typeof setup>>['create'],
    cat: Awaited<ReturnType<typeof setup>>['cat'],
    scope: AccessScope = sandro,
    extra: Record<string, unknown> = {},
  ) =>
    create.execute(scope, {
      context: 'personal',
      type: 'income',
      description: 'Salário',
      amountCents: 600_000,
      categoryId: cat(scope.userId, 'salary'),
      bank: 'itau',
      paymentMethod: 'transfer',
      dayOfMonth: 5,
      ...extra,
    });

  it('pessoal ok: tipo income; gera lançamentos de receita (na criação e na rotina)', async () => {
    const { create, cat, clock, job, generated, store } = await setup('2026-11-05');
    const r = await salario(create, cat);
    expect(r.recurring.type).toBe('income');
    const first = r.generated[0]?.transaction.props;
    expect(first?.type).toBe('income');
    expect(first?.bank).toBe('itau');
    expect(first?.amount.cents).toBe(600_000);
    clock.at('2027-01-06');
    expect((await job.execute()).generated).toBe(2);
    expect(generated(r.recurring.id)).toEqual(['2026-11-05', '2026-12-05', '2027-01-05']);
    expect(
      store.transactions
        .filter((t) => t.props.recurrence?.recurringId === r.recurring.id)
        .every((t) => t.props.type === 'income'),
    ).toBe(true);
  });

  it('casal → recusado com mensagem clara; categoria de despesa → recusada', async () => {
    const { create, cat } = await setup();
    await expect(
      create.execute(sandro, {
        context: 'household',
        householdId: 'casa',
        type: 'income',
        description: 'Aluguel recebido',
        amountCents: 100_000,
        categoryId: cat('casa', 'housing'),
        dayOfMonth: 5,
      }),
    ).rejects.toThrow(RECURRING_HOUSEHOLD_INCOME_MESSAGE);
    await expect(
      salario(create, cat, sandro, { categoryId: cat('sandro', 'subscriptions') }),
    ).rejects.toThrow(/categoria de receita/);
  });

  it('tipo é imutável: PATCH com outro tipo → validação; mesmo tipo passa', async () => {
    const { create, cat, update, netflix } = await setup();
    const r = await salario(create, cat);
    await expect(
      update.execute(sandro, r.recurring.id, {
        type: 'expense',
        categoryId: cat('sandro', 'other'),
      }),
    ).rejects.toThrow(RECURRING_TYPE_IMMUTABLE_MESSAGE);
    await expect(
      update.execute(sandro, r.recurring.id, { type: 'expense' }),
    ).rejects.toBeInstanceOf(ValidationError);
    const same = await update.execute(sandro, r.recurring.id, {
      type: 'income',
      amountCents: 650_000,
    });
    expect(same.recurring.props.amount.cents).toBe(650_000);
    // Despesa não vira receita (nem trocando para uma categoria de receita).
    const n = await netflix();
    await expect(
      update.execute(sandro, n.recurring.id, { categoryId: cat('sandro', 'salary') }),
    ).rejects.toThrow(/categoria de despesa/);
  });

  it('resumo: monthlyTotal só despesas, monthlyIncome só receitas; isolamento', async () => {
    const { create, cat, netflix, aluguel, list, get } = await setup();
    const r = await salario(create, cat);
    await salario(create, cat, sandro, { description: 'Futuro', startsOn: '2026-12-10' });
    await netflix();
    await aluguel();
    const personal = await list.execute(sandro, { context: 'personal', status: 'active' });
    expect(personal.summary.monthlyTotal.cents).toBe(5_590);
    expect(personal.summary.monthlyIncome.cents).toBe(600_000);
    const all = await list.execute(sandro, { context: 'all', status: 'active' });
    expect(all.summary.monthlyTotal.cents).toBe(5_590 + 250_001);
    expect(all.summary.monthlyIncome.cents).toBe(600_000);
    const casa = await list.execute(sandro, {
      context: 'household',
      householdId: 'casa',
      status: 'active',
    });
    expect(casa.summary.monthlyIncome.cents).toBe(0);
    // Laura (mesmo casal) e Ana não veem a receita recorrente de Sandro.
    const lauraAll = await list.execute(laura, { context: 'all', status: 'all' });
    expect(lauraAll.items.some((i) => i.recurring.type === 'income')).toBe(false);
    expect(lauraAll.summary.monthlyIncome.cents).toBe(0);
    await expect(get.execute(laura, r.recurring.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(get.execute(ana, r.recurring.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});
