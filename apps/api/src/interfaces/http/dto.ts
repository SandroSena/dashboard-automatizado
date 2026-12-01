/** Conversões entidade/read model → DTO (`@repo/shared`). Entidades não vazam para HTTP. */
import type {
  BalanceStatusDto,
  StartingBalanceDto,
  BudgetDto,
  CategoryDto,
  CategoryRefDto,
  DailyBreakdownDto,
  HouseholdBalanceDto,
  HouseholdMemberDto,
  InstallmentItemDto,
  InstallmentPurchaseDto,
  InstallmentPurchaseSummaryDto,
  ListInstallmentPurchasesResponse,
  MeResponse,
  MonthRangeDto,
  MonthlySummaryDto,
  PersonalTokenDto,
  ListRecurringResponse,
  PreviewRecurringResponse,
  RecurringForecastDto,
  RecurringForecastDetailsDto,
  RecurringForecastItemDto,
  ForecastTransactionItemDto,
  RecurringChangeResponse,
  RecurringDto,
  SearchResponse,
  SearchResultDto,
  SettlementDto,
  SpendingByBankDto,
  SpendingByCategoryDto,
  TransactionDto,
  UpcomingInstallmentsDto,
} from '@repo/shared';
import type {
  BalanceStatus,
  BalanceStatusCurrent,
} from '../../application/use-cases/balance-status/get-balance-status.js';
import type { BudgetView } from '../../application/use-cases/budgets/list-budgets.js';
import type { DailyBreakdown } from '../../application/use-cases/dashboard/get-daily-breakdown.js';
import type { GetMonthlySummary } from '../../application/use-cases/dashboard/get-monthly-summary.js';
import type { MonthRange } from '../../application/use-cases/dashboard/get-month-range.js';
import type { SpendingByBank } from '../../application/use-cases/dashboard/get-spending-by-bank.js';
import type {
  ForecastGroup,
  ForecastTransactionItem,
  RecurringForecastDetails,
} from '../../application/use-cases/dashboard/get-recurring-forecast-details.js';
import type {
  ForecastTotals,
  RecurringForecast,
  RecurringForecastItem,
} from '../../application/use-cases/dashboard/get-recurring-forecast.js';
import type { GetSpendingByCategory } from '../../application/use-cases/dashboard/get-spending-by-category.js';
import type { UpcomingInstallments } from '../../application/use-cases/dashboard/get-upcoming-installments.js';
import type { MonthWindow } from '../../application/use-cases/dashboard/month-window.js';
import type { MeView } from '../../application/use-cases/get-me.js';
import type { GetHouseholdBalance } from '../../application/use-cases/households/get-household-balance.js';
import type { MemberView } from '../../application/use-cases/households/member-view.js';
import type { InstallmentPurchaseView } from '../../application/use-cases/transactions/get-installment-purchase.js';
import type {
  InstallmentPurchasePage,
  InstallmentPurchaseRow,
} from '../../application/use-cases/transactions/list-installment-purchases.js';
import type {
  RecurringChangeResult,
  RecurringView,
} from '../../application/use-cases/recurring/recurring-view.js';
import type { ListRecurringExpensesResult } from '../../application/use-cases/recurring/list-recurring-expenses.js';
import type { RecurringSchedulePreview } from '../../application/use-cases/recurring/preview-recurring-schedule.js';
import type { TransactionCursor } from '../../application/use-cases/transactions/list-transactions.js';
import type {
  SearchResult,
  SearchResultView,
} from '../../application/use-cases/transactions/search-transactions.js';
import type { TransactionView } from '../../application/use-cases/transactions/transaction-view.js';
import type { Category } from '../../domain/category.js';
import type { Period } from '../../domain/civil-date.js';
import type { FinancialContext } from '../../domain/context.js';
import type { InstallmentLine } from '../../domain/installment-purchase.js';
import type { PersonalToken } from '../../domain/personal-token.js';
import type { Settlement } from '../../domain/settlement.js';
import type { StartingBalance } from '../../domain/starting-balance.js';

export const iso = (d: Date): string => d.toISOString();
export const isoOrNull = (d: Date | null | undefined): string | null =>
  d ? d.toISOString() : null;

export function contextDto(context: FinancialContext): {
  context: 'personal' | 'household';
  householdId: string | null;
} {
  return context.kind === 'personal'
    ? { context: 'personal', householdId: null }
    : { context: 'household', householdId: context.householdId };
}

export const periodDto = (p: Period): { from: string; to: string } => ({
  from: p.start.toString(),
  to: p.end.toString(),
});

export function categoryRefDto(c: Category): CategoryRefDto {
  return {
    id: c.id,
    name: c.name,
    kind: c.kind,
    systemKey: c.systemKey,
    colorIndex: c.props.colorIndex,
    customColor: c.props.customColor,
  };
}

export function categoryDto(c: Category): CategoryDto {
  return {
    ...categoryRefDto(c),
    ...contextDto(c.context),
    aliases: [...c.props.aliases],
    archived: c.isArchived,
    archivedAt: isoOrNull(c.props.archivedAt),
  };
}

export function transactionDto({ transaction, category }: TransactionView): TransactionDto {
  const p = transaction.props;
  return {
    id: p.id,
    ...contextDto(p.context),
    type: p.type,
    amountCents: p.amount.cents,
    occurredOn: p.occurredOn.toString(),
    description: p.description,
    paymentMethod: p.paymentMethod,
    bank: p.bank,
    category: categoryRefDto(category),
    paidByUserId: p.paidByUserId,
    createdByUserId: p.createdByUserId,
    installment: p.installment ? { ...p.installment } : null,
    recurringId: p.recurrence?.recurringId ?? null,
  };
}

/** Quantas próximas datas de cobrança vão no DTO (a UI não calcula datas). */
export const NEXT_OCCURRENCES = 3;

export function recurringDto({ recurring, category }: RecurringView): RecurringDto {
  const p = recurring.props;
  const canceled = recurring.isCanceled;
  return {
    id: p.id,
    ...contextDto(p.context),
    type: p.type,
    description: p.description,
    amountCents: p.amount.cents,
    category: categoryRefDto(category),
    paymentMethod: p.paymentMethod,
    bank: p.bank,
    dayOfMonth: p.dayOfMonth,
    startsOn: p.startsOn.toString(),
    nextOccurrenceOn: canceled ? null : p.nextChargeOn.toString(),
    nextOccurrences: recurring.upcomingCharges(NEXT_OCCURRENCES).map((d) => d.toString()),
    lastOccurrenceOn: p.lastChargedOn?.toString() ?? null,
    generatedCount: p.generatedCount,
    status: canceled ? 'canceled' : 'active',
    canceledAt: isoOrNull(p.canceledAt),
    createdByUserId: p.createdByUserId,
    paidByUserId: recurring.paidByUserId,
    createdAt: iso(p.createdAt),
  };
}

export function recurringListDto(r: ListRecurringExpensesResult): ListRecurringResponse {
  return {
    items: r.items.map(recurringDto),
    summary: {
      monthlyTotalCents: r.summary.monthlyTotal.cents,
      monthlyIncomeCents: r.summary.monthlyIncome.cents,
      yourShareCents: r.summary.yourShare?.cents ?? null,
    },
  };
}

export function recurringPreviewDto(p: RecurringSchedulePreview): PreviewRecurringResponse {
  return {
    firstOccurrenceOn: p.firstOccurrenceOn.toString(),
    nextOccurrences: p.nextOccurrences.map((d) => d.toString()),
    generatesOnSave: p.generatesOnSave,
  };
}

export function recurringChangeDto(r: RecurringChangeResult): RecurringChangeResponse {
  return { recurring: recurringDto(r), generated: r.generated.map(transactionDto) };
}

/** URL da foto com a versão (`updated_at` em ms) para quebrar o cache do navegador. */
export function avatarUrlFor(userId: string, updatedAt: Date): string {
  return `/api/users/${userId}/avatar?v=${String(updatedAt.getTime())}`;
}

/** `null` = sem foto (ou não visível). */
export function avatarUrl(userId: string, updatedAt: Date | null): string | null {
  return updatedAt ? avatarUrlFor(userId, updatedAt) : null;
}

export function memberDto(m: MemberView): HouseholdMemberDto {
  return {
    userId: m.userId,
    displayName: m.displayName,
    role: m.role,
    joinedAt: iso(m.joinedAt),
    joinOrder: m.joinOrder,
    isCurrentUser: m.isCurrentUser,
    former: m.former,
    leftAt: isoOrNull(m.leftAt),
    avatarUrl: avatarUrl(m.userId, m.avatarUpdatedAt),
  };
}

export function settlementDto(s: Settlement): SettlementDto {
  const p = s.props;
  return {
    id: p.id,
    householdId: p.householdId,
    fromUserId: p.fromUserId,
    toUserId: p.toUserId,
    amountCents: p.amount.cents,
    settledOn: p.settledOn.toString(),
    note: p.note,
    createdByUserId: p.createdByUserId,
  };
}

export function tokenDto(t: PersonalToken): PersonalTokenDto {
  const p = t.props;
  return {
    id: p.id,
    name: p.name,
    prefix: `fin_pat_${p.prefix}`,
    scopes: [...p.scopes],
    createdAt: iso(p.createdAt),
    lastUsedAt: isoOrNull(p.lastUsedAt),
    expiresAt: isoOrNull(p.expiresAt),
    revokedAt: isoOrNull(p.revokedAt),
  };
}

// Cursor opaco: base64url de "AAAA-MM-DD|uuid".
const CURSOR_RE = /^(\d{4}-\d{2}-\d{2})\|([0-9a-f-]{36})$/;

export function encodeCursor(c: TransactionCursor | null): string | null {
  return c ? Buffer.from(`${c.occurredOn}|${c.id}`, 'utf8').toString('base64url') : null;
}

export function decodeCursor(raw: string | undefined): TransactionCursor | undefined {
  if (!raw) return undefined;
  const m = CURSOR_RE.exec(Buffer.from(raw, 'base64url').toString('utf8'));
  if (!m?.[1] || !m[2]) return undefined;
  return { occurredOn: m[1], id: m[2] };
}

// ─── Read models compartilhados por rotas HTTP e tools MCP ──────────────────────────────

type SummaryView = Awaited<ReturnType<GetMonthlySummary['execute']>>;
type SpendingView = Awaited<ReturnType<GetSpendingByCategory['execute']>>;
type BalanceView = Awaited<ReturnType<GetHouseholdBalance['execute']>>;

export const monthWindowDto = (w: MonthWindow) => ({
  month: w.month.toString(),
  period: periodDto(w.period),
  isPartialMonth: w.isPartialMonth,
  monthStatus: w.monthStatus,
});

export function monthlySummaryDto(s: SummaryView): MonthlySummaryDto {
  return {
    ...contextDto(s.context),
    ...monthWindowDto(s),
    incomeCents: s.incomeCents,
    expenseCents: s.expenseCents,
    balanceCents: s.balanceCents,
    savingsRate: s.savingsRate,
    count: s.count,
    incomeCount: s.incomeCount,
    expenseCount: s.expenseCount,
    previous: {
      month: s.previous.month.toString(),
      period: periodDto(s.previous.period),
      incomeCents: s.previous.incomeCents,
      expenseCents: s.previous.expenseCents,
      balanceCents: s.previous.balanceCents,
      savingsRate: s.previous.savingsRate,
      count: s.previous.count,
      incomeCount: s.previous.incomeCount,
      expenseCount: s.previous.expenseCount,
      hasTransactions: s.previous.hasTransactions,
    },
    pace: { ...s.pace },
    change: s.change,
  };
}

export function dailyBreakdownDto(d: DailyBreakdown): DailyBreakdownDto {
  return {
    ...contextDto(d.context),
    ...monthWindowDto(d),
    today: d.today.toString(),
    daysInMonth: d.daysInMonth,
    elapsedDays: d.elapsedDays,
    incomeCents: d.incomeCents,
    expenseCents: d.expenseCents,
    days: d.days.map((p) => ({
      date: p.date.toString(),
      incomeCents: p.incomeCents,
      expenseCents: p.expenseCents,
      cumulativeExpenseCents: p.cumulativeExpenseCents,
      count: p.count,
    })),
    weeks: d.weeks.map((w) => ({
      index: w.index,
      from: w.from.toString(),
      to: w.to.toString(),
      status: w.status,
      incomeCents: w.incomeCents,
      expenseCents: w.expenseCents,
    })),
    topDay: d.topDay
      ? {
          date: d.topDay.date.toString(),
          expenseCents: d.topDay.expenseCents,
          largestExpense: d.topDay.largestExpense ? { ...d.topDay.largestExpense } : null,
        }
      : null,
    zeroExpenseDays: d.zeroExpenseDays,
    averageDailyExpenseCents: d.averageDailyExpenseCents,
    previousAverage: d.previousAverage
      ? {
          month: d.previousAverage.month.toString(),
          averageDailyExpenseCents: d.previousAverage.averageDailyExpenseCents,
          changeRatio: d.previousAverage.changeRatio,
        }
      : null,
    projection: d.projection ? { ...d.projection } : null,
    projectionAvailableFrom: d.projectionAvailableFrom?.toString() ?? null,
    ...(d.members ? { members: d.members } : {}),
  };
}

export function spendingByCategoryDto(r: SpendingView): SpendingByCategoryDto {
  return {
    ...contextDto(r.context),
    ...monthWindowDto(r),
    totalCents: r.totalCents,
    items: r.items.map((i) => ({
      category: categoryRefDto(i.category),
      totalCents: i.totalCents,
      count: i.count,
      share: i.share,
    })),
  };
}

export function spendingByBankDto(r: SpendingByBank): SpendingByBankDto {
  return {
    ...contextDto(r.context),
    ...monthWindowDto(r),
    totalCents: r.totalCents,
    items: r.items.map((i) => ({
      bank: i.bank,
      totalCents: i.totalCents,
      count: i.count,
      share: i.share,
    })),
  };
}

export const budgetDto = ({ budget, category }: BudgetView): BudgetDto => ({
  id: budget.props.id,
  ...contextDto(budget.props.context),
  month: budget.props.month.toString(),
  category: categoryRefDto(category),
  amountCents: budget.props.amount.cents,
});

export function householdBalanceDto(b: BalanceView): HouseholdBalanceDto {
  return {
    householdId: b.householdId,
    status: b.status,
    debtorUserId: b.debtorUserId,
    creditorUserId: b.creditorUserId,
    amountCents: b.amountCents,
    viewerRole: b.viewerRole,
    since: isoOrNull(b.since),
    members: b.members.map((m) => ({
      userId: m.userId,
      displayName: m.displayName,
      joinOrder: m.joinOrder,
      isCurrentUser: m.isCurrentUser,
      former: m.former,
      paidCents: m.paidCents,
      shareCents: m.shareCents,
      settlementsPaidCents: m.settlementsPaidCents,
      settlementsReceivedCents: m.settlementsReceivedCents,
      netCents: m.netCents,
    })),
  };
}

export function meDto(view: MeView): MeResponse {
  return {
    id: view.id,
    email: view.email,
    displayName: view.displayName,
    avatarUrl: avatarUrl(view.id, view.avatarUpdatedAt),
    dashboardHintDismissedAt: isoOrNull(view.dashboardHintDismissedAt),
    households: view.households.map((h) => ({
      id: h.id,
      name: h.name,
      role: h.role,
      members: h.members.map(memberDto),
    })),
  };
}

export function upcomingInstallmentsDto(r: UpcomingInstallments): UpcomingInstallmentsDto {
  return {
    ...contextDto(r.context),
    totalCents: r.totalCents,
    months: r.months.map((m) => ({ month: m.month, totalCents: m.totalCents })),
    items: r.items.flatMap(({ props: p }) =>
      p.installment
        ? [
            {
              transactionId: p.id,
              groupId: p.installment.groupId,
              description: p.description,
              categoryId: p.categoryId,
              amountCents: p.amount.cents,
              date: p.occurredOn.toString(),
              installment: { number: p.installment.number, total: p.installment.total },
            },
          ]
        : [],
    ),
  };
}

export function monthRangeDto(r: MonthRange): MonthRangeDto {
  return {
    ...(r.context ? contextDto(r.context) : { context: 'all' as const, householdId: null }),
    currentMonth: r.currentMonth.toString(),
    firstMonth: r.firstMonth?.toString() ?? null,
    lastMonth: r.lastMonth?.toString() ?? null,
    maxSelectableMonth: r.maxSelectableMonth.toString(),
  };
}

export function installmentItemDto(l: InstallmentLine): InstallmentItemDto {
  return {
    id: l.transaction.id,
    number: l.number,
    occurredOn: l.transaction.props.occurredOn.toString(),
    amountCents: l.transaction.amount.cents,
    status: l.status,
    paidByUserId: l.transaction.props.paidByUserId,
  };
}

export function installmentPurchaseSummaryDto(
  r: InstallmentPurchaseRow,
): InstallmentPurchaseSummaryDto {
  const { items, ...head } = installmentPurchaseDto(r);
  const first = items[0];
  const last = items.at(-1);
  if (!first || !last) throw new Error('Compra sem parcelas');
  return {
    ...head,
    parcelCount: items.length,
    paidCount: r.paidCount,
    firstDate: first.occurredOn,
    lastDate: last.occurredOn,
    periodItems: r.periodLines.map(installmentItemDto),
    next: r.next ? installmentItemDto(r.next) : null,
  };
}

export function installmentPurchasesPageDto(
  page: InstallmentPurchasePage,
): ListInstallmentPurchasesResponse {
  return {
    items: page.items.map(installmentPurchaseSummaryDto),
    nextCursor: encodeCursor(page.nextCursor),
    purchaseCount: page.purchaseCount,
    remainingCentsTotal: page.remainingCentsTotal,
  };
}

/** Data da 1ª e da última parcela existentes (por número). */
function lineDateRange(lines: readonly InstallmentLine[]): { firstDate: string; lastDate: string } {
  const first = lines[0];
  const last = lines.at(-1);
  if (!first || !last) throw new Error('Compra sem parcelas');
  return {
    firstDate: first.transaction.props.occurredOn.toString(),
    lastDate: last.transaction.props.occurredOn.toString(),
  };
}

function searchResultDto(r: SearchResultView): SearchResultDto {
  const p = r.purchase;
  return {
    transaction: transactionDto(r.view),
    purchase: p
      ? {
          groupId: p.groupId,
          description: p.description,
          installmentTotal: p.installmentTotal,
          parcelCount: p.lines.length,
          matchedCount: p.matchedCount,
          totalCents: p.total.cents,
          paidCents: p.paid.cents,
          remainingCents: p.remaining.cents,
          ...lineDateRange(p.lines),
          next: p.next ? installmentItemDto(p.next) : null,
        }
      : null,
  };
}

/** `GET /api/search` e a tool `search_transactions`. */
export function searchDto(r: SearchResult): SearchResponse {
  const group = (g: SearchResult['personal']) => ({
    total: g.total,
    items: g.items.map(transactionDto),
    results: g.results.map(searchResultDto),
    resultTotal: g.resultTotal,
  });
  return {
    query: r.query,
    total: r.total,
    resultTotal: r.resultTotal,
    personal: group(r.personal),
    households: r.households.map((g) => ({
      householdId: g.householdId,
      householdName: g.householdName,
      ...group(g),
    })),
  };
}

export function installmentPurchaseDto(r: InstallmentPurchaseView): InstallmentPurchaseDto {
  const ref = r.reference.props;
  return {
    groupId: r.groupId,
    ...contextDto(ref.context),
    type: ref.type,
    description: r.description,
    category: categoryRefDto(r.category),
    paymentMethod: ref.paymentMethod,
    bank: ref.bank,
    paidByUserId: ref.paidByUserId,
    installmentTotal: r.installmentTotal,
    missingNumbers: [...r.missingNumbers],
    totalCents: r.total.cents,
    paidCents: r.paid.cents,
    remainingCents: r.remaining.cents,
    items: r.lines.map(installmentItemDto),
  };
}

const recurringForecastItemDto = (i: RecurringForecastItem): RecurringForecastItemDto => ({
  recurringId: i.recurring.id,
  ...contextDto(i.recurring.context),
  description: i.recurring.props.description,
  category: categoryRefDto(i.category),
  bank: i.recurring.props.bank,
  chargeOn: i.chargeOn.toString(),
  amountCents: i.amountCents,
  yourShareCents: i.yourShareCents,
});

const forecastTotalsDto = (t: ForecastTotals): ForecastTotals => ({
  recurringCents: t.recurringCents,
  scheduledCents: t.scheduledCents,
  forecastCents: t.forecastCents,
  spentSoFarCents: t.spentSoFarCents,
  projectedTotalCents: t.projectedTotalCents,
});

export function recurringForecastDto(f: RecurringForecast): RecurringForecastDto {
  return {
    ...contextDto(f.context),
    ...monthWindowDto(f),
    consolidated: f.consolidated,
    items: f.items.map(recurringForecastItemDto),
    ...forecastTotalsDto(f),
    yourShare: f.yourShare ? forecastTotalsDto(f.yourShare) : null,
  };
}

const forecastGroupDto = <T, D>(g: ForecastGroup<T>, item: (t: T) => D) => ({
  count: g.count,
  totalCents: g.totalCents,
  yourShareCents: g.yourShareCents,
  truncated: g.truncated,
  items: g.items.map(item),
});

const forecastTransactionDto = (i: ForecastTransactionItem): ForecastTransactionItemDto => ({
  ...transactionDto(i),
  yourShareCents: i.yourShareCents,
});

export function recurringForecastDetailsDto(
  f: RecurringForecastDetails,
): RecurringForecastDetailsDto {
  return {
    ...contextDto(f.context),
    ...monthWindowDto(f),
    consolidated: f.consolidated,
    ...forecastTotalsDto(f),
    yourShare: f.yourShare ? forecastTotalsDto(f.yourShare) : null,
    spent: forecastGroupDto(f.spent, forecastTransactionDto),
    scheduled: forecastGroupDto(f.scheduled, forecastTransactionDto),
    recurring: forecastGroupDto(f.recurring, recurringForecastItemDto),
  };
}

export function startingBalanceDto(sb: StartingBalance): StartingBalanceDto {
  return {
    date: sb.date.toString(),
    amountCents: sb.amount.cents,
    updatedAt: sb.props.updatedAt.toISOString(),
  };
}

type FutureGroupView = BalanceStatusCurrent['upcoming']['futureIncome'];
type RecurringGroupView = BalanceStatusCurrent['upcoming']['recurring'];

const futureGroupDto = (g: FutureGroupView) => ({
  totalCents: g.totalCents,
  count: g.count,
  items: g.items.map((i) => transactionDto(i)),
});

const pendingRecurringDto = (g: RecurringGroupView) => ({
  totalCents: g.totalCents,
  count: g.count,
  items: g.items.map((i) => ({
    recurringId: i.recurring.id,
    description: i.recurring.props.description,
    category: categoryRefDto(i.category),
    bank: i.recurring.props.bank,
    chargeOn: i.chargeOn.toString(),
    amountCents: i.amountCents,
  })),
});

/** "Status financeiro" (ADR 0028): tudo calculado no caso de uso; aqui só a forma do contrato. */
export function balanceStatusDto(s: BalanceStatus): BalanceStatusDto {
  const c = s.current;
  const n = s.next;
  return {
    today: s.today.toString(),
    month: s.month.toString(),
    empty: s.empty,
    startingPoint: s.startingPoint ? startingBalanceDto(s.startingPoint) : null,
    countedFrom: s.countedFrom?.toString() ?? null,
    current: c && {
      month: c.month.toString(),
      carryInCents: c.carryInCents,
      carryInSource: c.carryInSource,
      todayBalanceCents: c.todayBalanceCents,
      closingCents: c.closingCents,
      incomeCents: c.incomeCents,
      expenseCents: c.expenseCents,
      monthResultCents: c.monthResultCents,
      launchedExpenseCents: c.launchedExpenseCents,
      launchedIncomeCents: c.launchedIncomeCents,
      hasIncome: c.hasIncome,
      income: futureGroupDto(c.income),
      expenses: futureGroupDto(c.expenses),
      happened: {
        ...c.happened,
        period: c.happened.period ? periodDto(c.happened.period) : null,
      },
      upcoming: {
        period: c.upcoming.period ? periodDto(c.upcoming.period) : null,
        incomeCents: c.upcoming.incomeCents,
        expenseCents: c.upcoming.expenseCents,
        futureIncome: futureGroupDto(c.upcoming.futureIncome),
        futureExpenses: futureGroupDto(c.upcoming.futureExpenses),
        recurring: pendingRecurringDto(c.upcoming.recurring),
        recurringIncome: pendingRecurringDto(c.upcoming.recurringIncome),
      },
      lowest: { date: c.lowest.date.toString(), balanceCents: c.lowest.balanceCents },
      recoversOn: c.recoversOn?.toString() ?? null,
    },
    next: n && {
      month: n.month.toString(),
      period: periodDto(n.period),
      carryInCents: n.carryInCents,
      incomeCents: n.incomeCents,
      launchedIncomeCents: n.launchedIncomeCents,
      expenseCents: n.expenseCents,
      launchedExpenseCents: n.launchedExpenseCents,
      monthResultCents: n.monthResultCents,
      closingCents: n.closingCents,
      hasIncome: n.hasIncome,
      income: futureGroupDto(n.income),
      expenses: futureGroupDto(n.expenses),
      recurring: pendingRecurringDto(n.recurring),
      recurringIncome: pendingRecurringDto(n.recurringIncome),
    },
    months: s.months.map((m) => ({
      month: m.month.toString(),
      carryInCents: m.carryInCents,
      carryInSource: m.carryInSource,
      incomeCents: m.incomeCents,
      expenseCents: m.expenseCents,
      closingCents: m.closingCents,
      monthResultCents: m.monthResultCents,
      status: m.status,
      hasIncome: m.hasIncome,
    })),
    daily: s.daily.map((p) => ({
      date: p.date.toString(),
      balanceCents: p.balanceCents,
      kind: p.kind,
    })),
  };
}
