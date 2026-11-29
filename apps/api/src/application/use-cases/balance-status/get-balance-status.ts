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
import { forecastCharges, type RecurringExpense } from '../../../domain/recurring-expense.js';
import type { StartingBalance } from '../../../domain/starting-balance.js';
import type { Transaction, TransactionType } from '../../../domain/transaction.js';
import type { AccessScope } from '../../access-scope.js';
import type { ScopedRepositories, UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { todayIn } from '../../support.js';

/** Máximo de lançamentos futuros listados por tipo (os totais e contagens são sempre exatos). */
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
  readonly incomeCents: number;
  readonly expenseCents: number;
  readonly hasIncome: boolean;
  readonly happened: {
    /** `null` = nada contado até hoje no mês (ponto de partida hoje). */
    readonly period: Period | null;
    readonly incomeCents: number;
    readonly incomeCount: number;
    readonly expenseCents: number;
    readonly expenseCount: number;
    /** Quantas das despesas foram lançadas por um recorrente. */
    readonly recurringExpenseCount: number;
  };
  readonly upcoming: {
    /** `null` = hoje é o último dia do mês (pode sobrar cobrança de hoje ainda não gerada). */
    readonly period: Period | null;
    readonly incomeCents: number;
    readonly expenseCents: number;
    readonly futureIncome: FutureGroup<FutureTransactionItem>;
    readonly futureExpenses: FutureGroup<FutureTransactionItem>;
    readonly recurring: FutureGroup<PendingRecurringItem>;
  };
  readonly lowest: { readonly date: CivilDate; readonly balanceCents: number };
  readonly recoversOn: CivilDate | null;
}

export interface BalanceStatus {
  readonly today: CivilDate;
  readonly month: YearMonth;
  readonly empty: boolean;
  readonly startingPoint: StartingBalance | null;
  /** Primeiro dia contado (`null` se vazio). */
  readonly countedFrom: CivilDate | null;
  readonly current: BalanceStatusCurrent | null;
  readonly months: readonly BalanceMonthRow[];
  readonly daily: readonly BalancePoint[];
}

/**
 * "Status financeiro" (ADR 0028) — só **pessoal** do usuário do scope (o contexto é sempre o
 * dele; nada de casal, nem a metade). Saldo transportado mês a mês do início até o mês corrente;
 * mês corrente completo = real (data ≤ hoje) + previsto (lançamentos já existentes com data
 * futura no mês + cobranças de recorrentes pessoais ativos ainda não geradas, pela mesma agenda
 * do `forecastCharges`). Meses futuros não entram em número nenhum.
 *
 * Agregações no banco (min de data, totais por mês, totais por dia do mês corrente); em memória
 * só as listas do "ainda vai acontecer" do mês corrente (limitadas).
 */
export class GetBalanceStatus {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope): Promise<BalanceStatus> {
    const today = todayIn(this.clock);
    const month = today.yearMonth;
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
      const charges = forecastCharges(recurringList, {
        month,
        today,
        viewerUserId: scope.userId,
      }).filter((c) => !after || c.chargeOn.isAfter(after));

      const window = planBalanceWindow({
        today,
        startingPoint,
        firstTransactionOn: first,
        hasPendingCharges: charges.length > 0,
      });
      if (window.empty) {
        return {
          today,
          month,
          empty: true,
          startingPoint: null,
          countedFrom: null,
          current: null,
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

      const timeline = buildBalanceTimeline({
        today,
        window,
        startingPoint,
        pastMonths,
        currentDays,
        pending: charges.map((c) => ({ chargeOn: c.chargeOn, amountCents: c.amount.cents })),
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
      const future = async (type: TransactionType): Promise<FutureTransactionItem[]> =>
        upcomingPeriod
          ? (await listFuture(repos, scope, personal, upcomingPeriod, type)).map((t) => ({
              transaction: t,
              category: categoryOf(t.categoryId),
            }))
          : [];
      const recurringItems = charges.map((c) => ({
        recurring: c.recurring,
        category: categoryOf(c.recurring.props.categoryId),
        chargeOn: c.chargeOn,
        amountCents: c.amount.cents,
      }));

      const lastRow = timeline.months.at(-1);
      if (!lastRow) throw new Error('mês corrente');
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
          incomeCents: lastRow.incomeCents,
          expenseCents: lastRow.expenseCents,
          hasIncome: timeline.hasIncome,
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
            incomeCents: timeline.upcoming.incomeCents,
            expenseCents: timeline.upcoming.expenseCents + timeline.pendingRecurringCents,
            futureIncome: {
              totalCents: timeline.upcoming.incomeCents,
              count: upcomingTotals.incomeCount,
              items: await future('income'),
            },
            futureExpenses: {
              totalCents: timeline.upcoming.expenseCents,
              count: upcomingTotals.expenseCount,
              items: await future('expense'),
            },
            recurring: {
              totalCents: Money.sum(recurringItems.map((i) => Money.ofCents(i.amountCents))).cents,
              count: recurringItems.length,
              items: recurringItems,
            },
          },
          lowest: timeline.lowest,
          recoversOn: timeline.recoversOn,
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

/** Lançamentos com data futura no mês corrente, por data (asc), no máximo o limite. */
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
