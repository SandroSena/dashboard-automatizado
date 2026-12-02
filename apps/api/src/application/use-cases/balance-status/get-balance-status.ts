import {
  buildBalanceTimeline,
  planBalanceWindow,
  type BalanceMonthRow,
  type BalancePoint,
  type CarryInSource,
} from '../../../domain/balance-status.js';
import type { Category } from '../../../domain/category.js';
import { CivilDate, Period, YearMonth } from '../../../domain/civil-date.js';
import type { FinancialContext } from '../../../domain/context.js';
import { Money } from '../../../domain/money.js';
import {
  forecastCharges,
  type RecurringExpense,
  type RecurringForecastCharge,
} from '../../../domain/recurring-expense.js';
import type { StartingBalance } from '../../../domain/starting-balance.js';
import type { Transaction, TransactionType } from '../../../domain/transaction.js';
import type { AccessScope } from '../../access-scope.js';
import type { ScopedRepositories, UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { todayIn } from '../../support.js';

/** Máximo de itens listados por lista (os totais e contagens são sempre exatos). */
export const BALANCE_STATUS_ITEMS_LIMIT = 100;

export interface PendingRecurringItem {
  readonly recurring: RecurringExpense;
  readonly category: Category;
  readonly chargeOn: CivilDate;
  readonly amountCents: number;
}

export interface FutureTransactionItem {
  readonly transaction: Transaction;
  readonly category: Category;
}

export interface FutureGroup<T> {
  readonly totalCents: number;
  readonly count: number;
  readonly items: readonly T[];
}

export interface BalanceStatusCurrent {
  readonly month: YearMonth;
  readonly carryInCents: number;
  readonly carryInSource: CarryInSource;
  readonly todayBalanceCents: number;
  readonly closingCents: number;
  /** Receitas do mês inteiro: lançadas + receitas recorrentes ainda não geradas. */
  readonly incomeCents: number;
  readonly expenseCents: number;
  /** Resultado do mês: `incomeCents − expenseCents` (com recorrentes; sem o saldo anterior). */
  readonly monthResultCents: number;
  /** Despesas lançadas no mês inteiro (já aconteceu + com data futura; sem os recorrentes a cair). */
  readonly launchedExpenseCents: number;
  /** Receitas lançadas no mês inteiro (sem as receitas recorrentes a cair). */
  readonly launchedIncomeCents: number;
  readonly hasIncome: boolean;
  /** Receitas lançadas no mês inteiro (dias contados), mesmo formato do `next.income`. */
  readonly income: FutureGroup<FutureTransactionItem>;
  /** Despesas lançadas no mês inteiro (dias contados), mesmo formato do `next.expenses`. */
  readonly expenses: FutureGroup<FutureTransactionItem>;
  readonly happened: {
    /** `null` = nada contado até hoje no mês (ponto de partida hoje, ou começa no próximo mês). */
    readonly period: Period | null;
    readonly incomeCents: number;
    readonly incomeCount: number;
    readonly expenseCents: number;
    readonly expenseCount: number;
    /** Quantas das despesas foram lançadas por um recorrente. */
    readonly recurringExpenseCount: number;
  };
  readonly upcoming: {
    /** `null` = nada a contar depois de hoje no mês (hoje é o último dia, ou começa no próximo). */
    readonly period: Period | null;
    readonly incomeCents: number;
    readonly expenseCents: number;
    readonly futureIncome: FutureGroup<FutureTransactionItem>;
    readonly futureExpenses: FutureGroup<FutureTransactionItem>;
    /** Despesas recorrentes ainda não geradas no mês. */
    readonly recurring: FutureGroup<PendingRecurringItem>;
    /** Receitas recorrentes ainda não geradas no mês (receita prevista). */
    readonly recurringIncome: FutureGroup<PendingRecurringItem>;
  };
  readonly lowest: { readonly date: CivilDate; readonly balanceCents: number };
  readonly recoversOn: CivilDate | null;
}

/** Próximo mês (todo previsto; revisão de 2026-11-29 do ADR 0028). */
export interface BalanceStatusNext {
  readonly month: YearMonth;
  /** Dias contados no próximo mês (o mês inteiro, ou do 1º lançamento se tudo começa nele). */
  readonly period: Period;
  /** = `closingCents` do mês corrente. */
  readonly carryInCents: number;
  /** Receitas lançadas + receitas recorrentes. */
  readonly incomeCents: number;
  /** Receitas lançadas com data no mês (= `income.totalCents`). */
  readonly launchedIncomeCents: number;
  /** Despesas lançadas + recorrentes. */
  readonly expenseCents: number;
  /** Despesas lançadas com data no mês (= `expenses.totalCents`). */
  readonly launchedExpenseCents: number;
  readonly monthResultCents: number;
  readonly closingCents: number;
  readonly hasIncome: boolean;
  /** Receitas já lançadas com data no próximo mês. */
  readonly income: FutureGroup<FutureTransactionItem>;
  /** Despesas já lançadas com data no próximo mês (parcelas e outras). */
  readonly expenses: FutureGroup<FutureTransactionItem>;
  /** Cobranças das despesas recorrentes pessoais ativas no próximo mês (agenda do `forecastCharges`). */
  readonly recurring: FutureGroup<PendingRecurringItem>;
  /** Cobranças das receitas recorrentes pessoais ativas no próximo mês (mesma agenda). */
  readonly recurringIncome: FutureGroup<PendingRecurringItem>;
}

export interface BalanceStatus {
  readonly today: CivilDate;
  readonly month: YearMonth;
  readonly empty: boolean;
  readonly startingPoint: StartingBalance | null;
  /** Primeiro dia contado (`null` se vazio). */
  readonly countedFrom: CivilDate | null;
  readonly current: BalanceStatusCurrent | null;
  readonly next: BalanceStatusNext | null;
  readonly months: readonly BalanceMonthRow[];
  readonly daily: readonly BalancePoint[];
}

/**
 * "Status financeiro" (ADR 0028) — só **pessoal** do usuário do scope (o contexto é sempre o
 * dele; nada de casal, nem a metade). Saldo transportado mês a mês do início até o **próximo
 * mês**; mês corrente completo = real (data ≤ hoje) + previsto (lançamentos já existentes com
 * data futura no mês + cobranças de recorrentes pessoais ativos ainda não geradas, pela mesma
 * agenda do `forecastCharges`: despesas recorrentes como gasto previsto, receitas recorrentes como
 * receita prevista). Próximo mês = veio (fim previsto do corrente) + lançados com data nele ±
 * cobranças dos recorrentes daquele mês. Depois do próximo mês nada entra.
 *
 * Agregações no banco (min de data, totais por mês, totais por dia do mês corrente, totais do
 * próximo mês); em memória só as listas (limitadas) e os recorrentes ativos.
 */
export class GetBalanceStatus {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope): Promise<BalanceStatus> {
    const today = todayIn(this.clock);
    const month = today.yearMonth;
    const nextMonth = month.next();
    const personal: FinancialContext = { kind: 'personal', ownerId: scope.userId };

    return await this.uow.run(scope, async (repos) => {
      const { queries } = repos;
      const startingPoint = await repos.startingBalance.find(scope);
      const after = startingPoint?.date ?? null;
      const { first } = await queries.dateRange(scope, personal);
      const recurringList = await repos.recurring.list(scope, {
        context: personal,
        status: 'active',
      });
      const allChargesOf = (m: YearMonth): RecurringForecastCharge[] =>
        forecastCharges(recurringList, { month: m, today, viewerUserId: scope.userId }).filter(
          (c) => !after || c.chargeOn.isAfter(after),
        );
      const allCharges = allChargesOf(month);
      const allNextCharges = allChargesOf(nextMonth);
      const charges = allCharges.filter((c) => c.recurring.isExpense);
      const nextCharges = allNextCharges.filter((c) => c.recurring.isExpense);
      const incomeCharges = allCharges.filter((c) => !c.recurring.isExpense);
      const nextIncomeCharges = allNextCharges.filter((c) => !c.recurring.isExpense);

      const window = planBalanceWindow({
        today,
        startingPoint,
        firstTransactionOn: first,
        hasPendingCharges: allCharges.length > 0,
        hasNextPendingCharges: allNextCharges.length > 0,
      });
      if (window.empty) {
        return {
          today,
          month,
          empty: true,
          startingPoint: null,
          countedFrom: null,
          current: null,
          next: null,
          months: [],
          daily: [],
        };
      }

      const pastMonths =
        window.firstMonth.compare(month) < 0
          ? (
              await queries.monthlyTotals(
                scope,
                personal,
                Period.between(window.countFrom, month.firstDay.addDays(-1)),
              )
            ).map((m) => ({
              month: YearMonth.parse(m.month),
              incomeCents: m.incomeCents,
              expenseCents: m.expenseCents,
            }))
          : [];

      const { currentFrom } = window;
      const currentDays = currentFrom
        ? aggregateDays(
            await queries.dailyTotals(scope, personal, Period.between(currentFrom, month.lastDay)),
          )
        : [];

      const nextPeriod = Period.between(window.nextFrom, nextMonth.lastDay);
      const nextTotals = await queries.totals(scope, personal, nextPeriod);

      const toPending = (list: readonly RecurringForecastCharge[]) =>
        list.map((c) => ({ chargeOn: c.chargeOn, amountCents: c.amount.cents }));
      const timeline = buildBalanceTimeline({
        today,
        window,
        startingPoint,
        pastMonths,
        currentDays,
        pending: toPending(charges),
        nextFlow: { incomeCents: nextTotals.incomeCents, expenseCents: nextTotals.expenseCents },
        nextPending: toPending(nextCharges),
        pendingIncome: toPending(incomeCharges),
        nextPendingIncome: toPending(nextIncomeCharges),
      });

      const happenedPeriod =
        currentFrom && !currentFrom.isAfter(today) ? Period.between(currentFrom, today) : null;
      const upcomingStart = currentFrom
        ? maxDate(today.addDays(1), currentFrom)
        : month.lastDay.addDays(1);
      const upcomingPeriod = upcomingStart.isAfter(month.lastDay)
        ? null
        : Period.between(upcomingStart, month.lastDay);

      const happenedTotals = happenedPeriod
        ? await queries.totals(scope, personal, happenedPeriod)
        : { incomeCents: 0, expenseCents: 0, incomeCount: 0, expenseCount: 0 };
      const recurringExpenseCount = happenedPeriod
        ? await queries.recurringExpenseCount(scope, personal, happenedPeriod)
        : 0;
      const currentPeriod = currentFrom ? Period.between(currentFrom, month.lastDay) : null;
      const currentTotals = currentPeriod
        ? await queries.totals(scope, personal, currentPeriod)
        : { incomeCents: 0, expenseCents: 0, incomeCount: 0, expenseCount: 0 };
      const upcomingTotals = upcomingPeriod
        ? await queries.totals(scope, personal, upcomingPeriod)
        : { incomeCents: 0, expenseCents: 0, incomeCount: 0, expenseCount: 0 };

      const categories = new Map(
        (await repos.categories.listByContext(scope, personal)).map((c) => [c.id, c]),
      );
      const categoryOf = (id: string): Category => {
        const c = categories.get(id);
        if (!c) throw new Error('categoria do lançamento');
        return c;
      };
      const listed = async (
        period: Period | null,
        type: TransactionType,
      ): Promise<FutureTransactionItem[]> =>
        period
          ? (await listFuture(repos, scope, personal, period, type)).map((t) => ({
              transaction: t,
              category: categoryOf(t.categoryId),
            }))
          : [];
      const recurringGroup = (
        list: readonly RecurringForecastCharge[],
      ): FutureGroup<PendingRecurringItem> => {
        const items = list.map((c) => ({
          recurring: c.recurring,
          category: categoryOf(c.recurring.props.categoryId),
          chargeOn: c.chargeOn,
          amountCents: c.amount.cents,
        }));
        return {
          totalCents: Money.sum(items.map((i) => Money.ofCents(i.amountCents))).cents,
          count: items.length,
          // A agenda dá no máximo uma cobrança por recorrente/mês; o limite é só por simetria.
          items: items.slice(0, BALANCE_STATUS_ITEMS_LIMIT),
        };
      };

      const lastCurrent = timeline.months.find((m) => m.status === 'current');
      if (!lastCurrent) throw new Error('mês corrente');
      const n = timeline.next;
      return {
        today,
        month,
        empty: false,
        startingPoint,
        countedFrom: window.countFrom,
        current: {
          month,
          carryInCents: timeline.carryInCents,
          carryInSource: timeline.carryInSource,
          todayBalanceCents: timeline.todayBalanceCents,
          closingCents: timeline.closingCents,
          incomeCents: lastCurrent.incomeCents,
          expenseCents: lastCurrent.expenseCents,
          monthResultCents: timeline.monthResultCents,
          launchedExpenseCents: timeline.happened.expenseCents + timeline.upcoming.expenseCents,
          launchedIncomeCents: timeline.happened.incomeCents + timeline.upcoming.incomeCents,
          hasIncome: timeline.hasIncome,
          income: {
            totalCents: timeline.happened.incomeCents + timeline.upcoming.incomeCents,
            count: currentTotals.incomeCount,
            items: await listed(currentPeriod, 'income'),
          },
          expenses: {
            totalCents: timeline.happened.expenseCents + timeline.upcoming.expenseCents,
            count: currentTotals.expenseCount,
            items: await listed(currentPeriod, 'expense'),
          },
          happened: {
            period: happenedPeriod,
            incomeCents: timeline.happened.incomeCents,
            incomeCount: happenedTotals.incomeCount,
            expenseCents: timeline.happened.expenseCents,
            expenseCount: happenedTotals.expenseCount,
            recurringExpenseCount,
          },
          upcoming: {
            period: upcomingPeriod,
            incomeCents: timeline.upcoming.incomeCents + timeline.pendingRecurringIncomeCents,
            expenseCents: timeline.upcoming.expenseCents + timeline.pendingRecurringCents,
            futureIncome: {
              totalCents: timeline.upcoming.incomeCents,
              count: upcomingTotals.incomeCount,
              items: await listed(upcomingPeriod, 'income'),
            },
            futureExpenses: {
              totalCents: timeline.upcoming.expenseCents,
              count: upcomingTotals.expenseCount,
              items: await listed(upcomingPeriod, 'expense'),
            },
            recurring: recurringGroup(charges),
            recurringIncome: recurringGroup(incomeCharges),
          },
          lowest: timeline.lowest,
          recoversOn: timeline.recoversOn,
        },
        next: {
          month: n.month,
          period: nextPeriod,
          carryInCents: n.carryInCents,
          incomeCents: n.incomeCents,
          launchedIncomeCents: n.launchedIncomeCents,
          expenseCents: n.expenseCents,
          launchedExpenseCents: n.launchedExpenseCents,
          monthResultCents: n.monthResultCents,
          closingCents: n.closingCents,
          hasIncome: n.hasIncome,
          income: {
            totalCents: n.launchedIncomeCents,
            count: nextTotals.incomeCount,
            items: await listed(nextPeriod, 'income'),
          },
          expenses: {
            totalCents: n.launchedExpenseCents,
            count: nextTotals.expenseCount,
            items: await listed(nextPeriod, 'expense'),
          },
          recurring: recurringGroup(nextCharges),
          recurringIncome: recurringGroup(nextIncomeCharges),
        },
        months: timeline.months,
        daily: timeline.daily,
      };
    });
  }
}

const maxDate = (a: CivilDate, b: CivilDate): CivilDate => (a.isAfter(b) ? a : b);

/** Totais por dia (pessoal: uma linha por dia; soma por segurança se vier mais de uma). */
function aggregateDays(
  rows: readonly { date: string; incomeCents: number; expenseCents: number }[],
) {
  const map = new Map<string, { incomeCents: number; expenseCents: number }>();
  for (const r of rows) {
    const g = map.get(r.date) ?? { incomeCents: 0, expenseCents: 0 };
    map.set(r.date, {
      incomeCents: g.incomeCents + r.incomeCents,
      expenseCents: g.expenseCents + r.expenseCents,
    });
  }
  return [...map].map(([date, g]) => ({ date: CivilDate.parse(date), ...g }));
}

/**
 * Lançamentos do período (resto do mês corrente ou o próximo mês), por data (asc), no máximo o
 * limite (os mais recentes do período, como no keyset da listagem).
 */
async function listFuture(
  repos: ScopedRepositories,
  scope: AccessScope,
  context: FinancialContext,
  period: Period,
  type: TransactionType,
): Promise<Transaction[]> {
  const list = await repos.transactions.list(scope, {
    context,
    from: period.start,
    to: period.end,
    type,
    limit: BALANCE_STATUS_ITEMS_LIMIT,
  });
  // A lista vem por data desc (keyset); o "ainda vai acontecer" lê melhor por data asc.
  return [...list].sort(
    (a, b) =>
      a.props.occurredOn.compare(b.props.occurredOn) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}
