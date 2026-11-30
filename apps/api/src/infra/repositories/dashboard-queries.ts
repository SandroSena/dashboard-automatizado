import { and, asc, desc, eq, gt, gte, isNotNull, lte, sql } from 'drizzle-orm';
import type { AccessScope } from '../../application/access-scope.js';
import type {
  BalanceTotals,
  BankTotal,
  CategoryTotal,
  ContextTotals,
  DailyTotalsRow,
  DashboardQueries,
  DateRange,
  FutureHouseholdExpense,
  HouseholdShareTotal,
  MemberSpendingRow,
  MonthTotals,
} from '../../application/ports/repositories.js';
import { CivilDate, type Period } from '../../domain/civil-date.js';
import type { FinancialContext } from '../../domain/context.js';
import { Money } from '../../domain/money.js';
import type { Transaction } from '../../domain/transaction.js';
import type { DbTransaction } from '../db/client.js';
import { settlements, transactions as t } from '../db/schema/index.js';
import { contextWhere, toTransaction } from './mappers.js';

const inPeriod = (period: Period) =>
  and(gte(t.occurredOn, period.start.toString()), lte(t.occurredOn, period.end.toString()));

/** `sum(bigint)` volta como string (numeric) no pg — converte com segurança. */
const n = (value: unknown): number => {
  const num = Number(value ?? 0);
  if (!Number.isSafeInteger(num)) throw new Error('Soma fora do intervalo seguro');
  return num;
};

/** Parcelas (despesas parceladas) do contexto com data depois de `after`. */
const upcomingWhere = (scope: AccessScope, context: FinancialContext, after: CivilDate) =>
  and(
    contextWhere(scope, context),
    eq(t.type, 'expense'),
    isNotNull(t.installmentGroupId),
    gt(t.occurredOn, after.toString()),
  );

function assertHousehold(scope: AccessScope, householdId: string): void {
  if (!scope.householdIds.includes(householdId)) throw new Error('Casal fora do scope');
}

/**
 * Agregações do dashboard, calculadas no banco (índices parciais por contexto/data/categoria/
 * pagador). Sempre com filtro de contexto do scope + RLS.
 */
export class DrizzleDashboardQueries implements DashboardQueries {
  constructor(private readonly tx: DbTransaction) {}

  async dateRange(scope: AccessScope, context?: FinancialContext): Promise<DateRange> {
    // min/max por contexto usam os índices parciais (contexto, occurred_on); "todos" = cada
    // contexto do scope separado (evita o OR, que não usa o índice para min/max).
    const contexts: FinancialContext[] = context
      ? [context]
      : [
          { kind: 'personal', ownerId: scope.userId },
          ...scope.householdIds.map((householdId) => ({
            kind: 'household' as const,
            householdId,
          })),
        ];
    let first: string | null = null;
    let last: string | null = null;
    for (const c of contexts) {
      const [row] = await this.tx
        .select({
          first: sql<string | null>`min(${t.occurredOn})::text`,
          last: sql<string | null>`max(${t.occurredOn})::text`,
        })
        .from(t)
        .where(contextWhere(scope, c));
      if (row?.first && (!first || row.first < first)) first = row.first;
      if (row?.last && (!last || row.last > last)) last = row.last;
    }
    return {
      first: first ? CivilDate.parse(first) : null,
      last: last ? CivilDate.parse(last) : null,
    };
  }

  async totals(
    scope: AccessScope,
    context: FinancialContext,
    period: Period,
  ): Promise<ContextTotals> {
    const [row] = await this.tx
      .select({
        income: sql<string>`coalesce(sum(${t.amountCents}) filter (where ${t.type} = 'income'), 0)`,
        expense: sql<string>`coalesce(sum(${t.amountCents}) filter (where ${t.type} = 'expense'), 0)`,
        incomeCount: sql<number>`(count(*) filter (where ${t.type} = 'income'))::int`,
        expenseCount: sql<number>`(count(*) filter (where ${t.type} = 'expense'))::int`,
      })
      .from(t)
      .where(and(contextWhere(scope, context), inPeriod(period)));
    return {
      incomeCents: n(row?.income),
      expenseCents: n(row?.expense),
      incomeCount: row?.incomeCount ?? 0,
      expenseCount: row?.expenseCount ?? 0,
    };
  }

  async dailyTotals(
    scope: AccessScope,
    context: FinancialContext,
    period: Period,
  ): Promise<DailyTotalsRow[]> {
    // Usa o índice parcial (contexto, occurred_on desc): no máximo 31 dias × pagadores.
    const day = sql<string>`${t.occurredOn}::text`;
    const rows = await this.tx
      .select({
        date: day,
        payer: t.paidByUserId,
        income: sql<string>`coalesce(sum(${t.amountCents}) filter (where ${t.type} = 'income'), 0)`,
        expense: sql<string>`coalesce(sum(${t.amountCents}) filter (where ${t.type} = 'expense'), 0)`,
        count: sql<number>`count(*)::int`,
      })
      .from(t)
      .where(and(contextWhere(scope, context), inPeriod(period)))
      .groupBy(t.occurredOn, t.paidByUserId)
      .orderBy(t.occurredOn);
    return rows.map((r) => ({
      date: r.date,
      paidByUserId: r.payer,
      incomeCents: n(r.income),
      expenseCents: n(r.expense),
      count: r.count,
    }));
  }

  async spendingByCategory(
    scope: AccessScope,
    context: FinancialContext,
    period: Period,
  ): Promise<CategoryTotal[]> {
    const rows = await this.tx
      .select({
        categoryId: t.categoryId,
        total: sql<string>`sum(${t.amountCents})`,
        count: sql<number>`count(*)::int`,
      })
      .from(t)
      .where(and(contextWhere(scope, context), eq(t.type, 'expense'), inPeriod(period)))
      .groupBy(t.categoryId);
    return rows.map((r) => ({ categoryId: r.categoryId, totalCents: n(r.total), count: r.count }));
  }

  async spendingByBank(
    scope: AccessScope,
    context: FinancialContext,
    period: Period,
  ): Promise<BankTotal[]> {
    const rows = await this.tx
      .select({
        bank: t.bank,
        total: sql<string>`sum(${t.amountCents})`,
        count: sql<number>`count(*)::int`,
      })
      .from(t)
      .where(and(contextWhere(scope, context), eq(t.type, 'expense'), inPeriod(period)))
      .groupBy(t.bank);
    return rows.map((r) => ({ bank: r.bank, totalCents: n(r.total), count: r.count }));
  }

  async monthlyTotals(
    scope: AccessScope,
    context: FinancialContext,
    period: Period,
    categoryId?: string,
  ): Promise<MonthTotals[]> {
    const month = sql<string>`to_char(${t.occurredOn}, 'YYYY-MM')`;
    const rows = await this.tx
      .select({
        month,
        income: sql<string>`coalesce(sum(${t.amountCents}) filter (where ${t.type} = 'income'), 0)`,
        expense: sql<string>`coalesce(sum(${t.amountCents}) filter (where ${t.type} = 'expense'), 0)`,
      })
      .from(t)
      .where(
        and(
          contextWhere(scope, context),
          inPeriod(period),
          categoryId ? eq(t.categoryId, categoryId) : undefined,
        ),
      )
      .groupBy(month)
      .orderBy(month);
    return rows.map((r) => ({
      month: r.month,
      incomeCents: n(r.income),
      expenseCents: n(r.expense),
    }));
  }

  async topExpenses(
    scope: AccessScope,
    context: FinancialContext,
    period: Period,
    limit: number,
  ): Promise<Transaction[]> {
    const rows = await this.tx
      .select()
      .from(t)
      .where(and(contextWhere(scope, context), eq(t.type, 'expense'), inPeriod(period)))
      .orderBy(desc(t.amountCents), desc(t.occurredOn), desc(t.id))
      .limit(limit);
    return rows.map(toTransaction);
  }

  async upcomingInstallmentsByMonth(
    scope: AccessScope,
    context: FinancialContext,
    after: CivilDate,
  ): Promise<{ month: string; totalCents: number }[]> {
    const month = sql<string>`to_char(${t.occurredOn}, 'YYYY-MM')`;
    const rows = await this.tx
      .select({ month, total: sql<string>`sum(${t.amountCents})` })
      .from(t)
      .where(upcomingWhere(scope, context, after))
      .groupBy(month)
      .orderBy(month);
    return rows.map((r) => ({ month: r.month, totalCents: n(r.total) }));
  }

  async upcomingInstallments(
    scope: AccessScope,
    context: FinancialContext,
    after: CivilDate,
    limit: number,
  ): Promise<Transaction[]> {
    const rows = await this.tx
      .select()
      .from(t)
      .where(upcomingWhere(scope, context, after))
      .orderBy(asc(t.occurredOn), asc(t.installmentNumber), asc(t.id))
      .limit(limit);
    return rows.map(toTransaction);
  }

  async recurringExpenseCount(
    scope: AccessScope,
    context: FinancialContext,
    period: Period,
  ): Promise<number> {
    const [row] = await this.tx
      .select({ count: sql<number>`count(*)::int` })
      .from(t)
      .where(
        and(
          contextWhere(scope, context),
          eq(t.type, 'expense'),
          isNotNull(t.recurringId),
          inPeriod(period),
        ),
      );
    return row?.count ?? 0;
  }

  async householdShares(
    scope: AccessScope,
    householdIds: readonly string[],
    period: Period,
  ): Promise<HouseholdShareTotal[]> {
    const ids = householdIds.filter((id) => scope.householdIds.includes(id));
    if (ids.length === 0) return [];
    // Parte de quem vê: pagou → total − floor(total/2) (centavo ímpar); senão floor(total/2).
    const rows = await this.tx
      .select({
        householdId: sql<string>`${t.householdId}`,
        categoryId: t.categoryId,
        share: sql<string>`sum(case when ${t.paidByUserId} = ${scope.userId}::uuid
          then ${t.amountCents} - ${t.amountCents} / 2 else ${t.amountCents} / 2 end)`,
      })
      .from(t)
      .where(
        and(
          sql`${t.householdId} in (${sql.join(
            ids.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})`,
          eq(t.type, 'expense'),
          inPeriod(period),
        ),
      )
      .groupBy(t.householdId, t.categoryId);
    return rows.map((r) => ({
      householdId: r.householdId,
      categoryId: r.categoryId,
      shareCents: n(r.share),
    }));
  }

  async balanceTotals(
    scope: AccessScope,
    householdId: string,
    since: Date | null,
    until: CivilDate,
  ): Promise<BalanceTotals> {
    assertHousehold(scope, householdId);
    const expenses = await this.tx
      .select({
        payer: t.paidByUserId,
        paid: sql<string>`sum(${t.amountCents})`,
        advanced: sql<string>`sum(${t.amountCents} / 2)`,
      })
      .from(t)
      .where(
        and(
          eq(t.householdId, householdId),
          // Só despesas até hoje (ADR 0024); futuras entram quando a data chegar.
          lte(t.occurredOn, until.toString()),
          since ? sql`${t.createdAt} > ${since}` : undefined,
        ),
      )
      .groupBy(t.paidByUserId);
    const pairs = await this.tx
      .select({
        from: settlements.fromUserId,
        to: settlements.toUserId,
        total: sql<string>`sum(${settlements.amountCents})`,
      })
      .from(settlements)
      .where(
        and(
          eq(settlements.householdId, householdId),
          // Acerto com data futura só conta quando a data chegar (revisão 2026-11-30, ADR 0024).
          lte(settlements.settledOn, until.toString()),
          since ? sql`${settlements.createdAt} > ${since}` : undefined,
        ),
      )
      .groupBy(settlements.fromUserId, settlements.toUserId);

    const paidByPayer = new Map<string, Money>();
    const advancedByPayer = new Map<string, Money>();
    for (const r of expenses) {
      if (!r.payer) continue;
      paidByPayer.set(r.payer, Money.ofCents(n(r.paid)));
      advancedByPayer.set(r.payer, Money.ofCents(n(r.advanced)));
    }
    return {
      paidByPayer,
      advancedByPayer,
      settlements: pairs.map((p) => ({
        fromUserId: p.from,
        toUserId: p.to,
        amount: Money.ofCents(n(p.total)),
      })),
    };
  }

  async futureHouseholdExpenses(
    scope: AccessScope,
    householdId: string,
    after: CivilDate,
  ): Promise<FutureHouseholdExpense[]> {
    assertHousehold(scope, householdId);
    // Uma linha por compra: parcelas do mesmo grupo juntas; avulsas pelo próprio id.
    const key = sql`coalesce(${t.installmentGroupId}, ${t.id})`;
    const rows = await this.tx
      .select({
        groupId: sql<string | null>`(array_agg(${t.installmentGroupId}))[1]`,
        transactionId: sql<string>`(array_agg(${t.id} order by ${t.occurredOn}, ${t.id}))[1]`,
        description: sql<string>`(array_agg(${t.description} order by ${t.occurredOn}, ${t.id}))[1]`,
        paidBy: sql<string>`(array_agg(${t.paidByUserId} order by ${t.occurredOn}, ${t.id}))[1]`,
        count: sql<number>`count(*)::int`,
        total: sql<string>`sum(${t.amountCents})`,
        next: sql<string>`min(${t.occurredOn})::text`,
        last: sql<string>`max(${t.occurredOn})::text`,
      })
      .from(t)
      .where(and(eq(t.householdId, householdId), gt(t.occurredOn, after.toString())))
      .groupBy(key)
      .orderBy(
        sql`min(${t.occurredOn})`,
        sql`(array_agg(${t.id} order by ${t.occurredOn}, ${t.id}))[1]`,
      );
    return rows.map((r) => ({
      installmentGroupId: r.groupId,
      transactionId: r.transactionId,
      description: r.description,
      paidByUserId: r.paidBy,
      count: r.count,
      totalCents: n(r.total),
      nextDate: CivilDate.parse(r.next),
      lastDate: CivilDate.parse(r.last),
    }));
  }

  async spendingByMember(
    scope: AccessScope,
    householdId: string,
    period: Period,
    categoryId?: string,
  ): Promise<MemberSpendingRow[]> {
    assertHousehold(scope, householdId);
    const month = sql<string>`to_char(${t.occurredOn}, 'YYYY-MM')`;
    const rows = await this.tx
      .select({
        month,
        categoryId: t.categoryId,
        payer: t.paidByUserId,
        total: sql<string>`sum(${t.amountCents})`,
        count: sql<number>`count(*)::int`,
      })
      .from(t)
      .where(
        and(
          eq(t.householdId, householdId),
          inPeriod(period),
          categoryId ? eq(t.categoryId, categoryId) : undefined,
        ),
      )
      .groupBy(month, t.categoryId, t.paidByUserId);
    return rows.flatMap((r) =>
      r.payer
        ? [
            {
              month: r.month,
              categoryId: r.categoryId,
              paidByUserId: r.payer,
              totalCents: n(r.total),
              count: r.count,
            },
          ]
        : [],
    );
  }
}
