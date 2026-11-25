import {
  Period,
  type CivilDate,
  type MonthStatus,
  type YearMonth,
} from '../../../domain/civil-date.js';
import type { FinancialContext } from '../../../domain/context.js';
import { NotFoundError } from '../../../domain/errors.js';
import {
  calendarWeeks,
  compareDailyAverage,
  daysBetween,
  elapsedDays,
  projectMonthExpense,
  projectionAvailableFrom,
  roundDiv,
  weekStatus,
  type DailyAverageChange,
  type ExpenseProjection,
} from '../../../domain/month-pace.js';
import type { AccessScope } from '../../access-scope.js';
import type { DailyTotalsRow, UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { resolveContext, resolveMonth, todayIn, type ContextInput } from '../../support.js';
import { memberViews } from '../households/member-view.js';
import { monthWindow, type MonthWindow } from './month-window.js';

export interface DailyPoint {
  readonly date: CivilDate;
  readonly incomeCents: number;
  readonly expenseCents: number;
  /** Despesas somadas do dia 1 até este dia. */
  readonly cumulativeExpenseCents: number;
  readonly count: number;
}

export interface WeekPoint {
  readonly index: number;
  readonly from: CivilDate;
  readonly to: CivilDate;
  /** `current` = semana de hoje (contada até hoje); `future` = ainda não chegou. */
  readonly status: MonthStatus;
  readonly incomeCents: number;
  readonly expenseCents: number;
}

export interface DailyBreakdown extends MonthWindow {
  readonly context: FinancialContext;
  readonly today: CivilDate;
  readonly daysInMonth: number;
  readonly elapsedDays: number;
  readonly incomeCents: number;
  readonly expenseCents: number;
  readonly days: DailyPoint[];
  readonly weeks: WeekPoint[];
  readonly topDay: {
    readonly date: CivilDate;
    readonly expenseCents: number;
    readonly largestExpense: {
      readonly transactionId: string;
      readonly description: string;
      readonly amountCents: number;
      readonly categoryId: string;
    } | null;
  } | null;
  readonly zeroExpenseDays: number;
  readonly averageDailyExpenseCents: number | null;
  /**
   * Média por dia do mês anterior **inteiro** (total ÷ dias dele) e a variação da média atual
   * sobre ela (P4). `null` no mês futuro, sem despesa no mês anterior (1º mês) ou média zero.
   */
  readonly previousAverage: (DailyAverageChange & { readonly month: YearMonth }) | null;
  readonly projection: (ExpenseProjection & { exceedsIncome: boolean | null }) | null;
  /** Dia (do mês corrente) a partir do qual há estimativa; `null` fora do mês corrente. */
  readonly projectionAvailableFrom: CivilDate | null;
  /** Só no casal: quanto cada membro (ativos e ex-membros) pagou em cada semana. */
  readonly members?: { userId: string; weeks: { index: number; paidCents: number }[] }[];
}

/**
 * O mês dia a dia (Fase 7, ADR 0025): série diária, semanas do calendário (domingo a sábado,
 * cortadas no mês), dia que mais pesou, dias sem gasto, média por dia decorrido e estimativa do
 * fim do mês (só no corrente). Mesma regra de contagem do resumo: corrente até hoje, passado
 * inteiro, futuro só o já lançado. Pessoal = só do dono; casal = só despesas do casal ativo.
 */
export class GetDailyBreakdown {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: ContextInput & { month?: string | undefined },
  ): Promise<DailyBreakdown> {
    const context = resolveContext(scope, input);
    const today = todayIn(this.clock);
    const window = monthWindow(resolveMonth(input.month, this.clock), today);
    const { month, period } = window;

    return await this.uow.run(scope, async (repos) => {
      let memberIds: string[] | null = null;
      if (context.kind === 'household') {
        const entry = await repos.households.findWithNames(scope, context.householdId);
        if (!entry?.household.isMember(scope.userId)) throw new NotFoundError('Casal');
        memberIds = memberViews(entry, scope).map((m) => m.userId);
      }

      const rows = await repos.queries.dailyTotals(scope, context, period);
      const byDate = new Map<string, { income: number; expense: number; count: number }>();
      for (const r of rows) {
        const g = byDate.get(r.date) ?? { income: 0, expense: 0, count: 0 };
        g.income += r.incomeCents;
        g.expense += r.expenseCents;
        g.count += r.count;
        byDate.set(r.date, g);
      }

      let cumulative = 0;
      const days: DailyPoint[] = daysBetween(period.start, period.end).map((date) => {
        const g = byDate.get(date.toString());
        const expenseCents = g?.expense ?? 0;
        cumulative += expenseCents;
        return {
          date,
          incomeCents: g?.income ?? 0,
          expenseCents,
          cumulativeExpenseCents: cumulative,
          count: g?.count ?? 0,
        };
      });
      const incomeCents = days.reduce((s, d) => s + d.incomeCents, 0);
      const expenseCents = cumulative;

      const inWeek = (date: string, from: CivilDate, to: CivilDate) =>
        date >= from.toString() && date <= to.toString();
      const monthWeeks = calendarWeeks(month);
      const weeks: WeekPoint[] = monthWeeks.map((w) => {
        const mine = days.filter((d) => inWeek(d.date.toString(), w.from, w.to));
        return {
          ...w,
          status: weekStatus(w, today),
          incomeCents: mine.reduce((s, d) => s + d.incomeCents, 0),
          expenseCents: mine.reduce((s, d) => s + d.expenseCents, 0),
        };
      });

      // Dia que mais pesou: maior despesa do dia; empate → o mais cedo.
      let top: DailyPoint | null = null;
      for (const d of days) {
        if (d.expenseCents > (top?.expenseCents ?? 0)) top = d;
      }
      let topDay: DailyBreakdown['topDay'] = null;
      if (top) {
        const [largest] = await repos.queries.topExpenses(
          scope,
          context,
          Period.between(top.date, top.date),
          1,
        );
        topDay = {
          date: top.date,
          expenseCents: top.expenseCents,
          largestExpense: largest
            ? {
                transactionId: largest.id,
                description: largest.props.description,
                amountCents: largest.amount.cents,
                categoryId: largest.categoryId,
              }
            : null,
        };
      }

      const elapsed = elapsedDays(month, today);
      // Comparação com o mês anterior inteiro (sempre passado quando há média atual). Se o mês
      // anterior foi o 1º mês de uso no contexto (nada lançado antes do dia 1 dele), ele pode
      // estar incompleto: não compara (decisão do usuário, 2026-11-25 — só a partir do 3º mês).
      let previousAverage: DailyBreakdown['previousAverage'] = null;
      const previousMonth = month.previous();
      const usedBefore =
        elapsed > 0 &&
        ((await repos.queries.dateRange(scope, context)).first?.isBefore(previousMonth.firstDay) ??
          false);
      if (usedBefore) {
        const prev = await repos.queries.totals(scope, context, Period.month(previousMonth));
        const change = compareDailyAverage({
          expenseCents,
          elapsedDays: elapsed,
          previousExpenseCents: prev.expenseCents,
          previousDays: previousMonth.daysInMonth,
        });
        previousAverage = change ? { ...change, month: previousMonth } : null;
      }
      const projection = projectMonthExpense({ month, today, expenseCents });

      return {
        context,
        ...window,
        today,
        daysInMonth: month.daysInMonth,
        elapsedDays: elapsed,
        incomeCents,
        expenseCents,
        days,
        weeks,
        topDay,
        zeroExpenseDays: days.filter((d) => d.expenseCents === 0).length,
        averageDailyExpenseCents: elapsed > 0 ? roundDiv(expenseCents, elapsed) : null,
        previousAverage,
        projectionAvailableFrom: projectionAvailableFrom(month, today),
        projection: projection
          ? {
              ...projection,
              exceedsIncome:
                context.kind === 'household' ? null : projection.expenseCents > incomeCents,
            }
          : null,
        ...(memberIds ? { members: membersByWeek(memberIds, rows, monthWeeks, inWeek) } : {}),
      };
    });
  }
}

function membersByWeek(
  memberIds: readonly string[],
  rows: readonly DailyTotalsRow[],
  weeks: readonly { index: number; from: CivilDate; to: CivilDate }[],
  inWeek: (date: string, from: CivilDate, to: CivilDate) => boolean,
): NonNullable<DailyBreakdown['members']> {
  return memberIds.map((userId) => ({
    userId,
    weeks: weeks.map((w) => ({
      index: w.index,
      paidCents: rows
        .filter((r) => r.paidByUserId === userId && inWeek(r.date, w.from, w.to))
        .reduce((s, r) => s + r.expenseCents, 0),
    })),
  }));
}
