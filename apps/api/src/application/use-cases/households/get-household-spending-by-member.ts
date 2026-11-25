import type { Category } from '../../../domain/category.js';
import { Period, YearMonth, type MonthStatus } from '../../../domain/civil-date.js';
import { NotFoundError, ValidationError } from '../../../domain/errors.js';
import { assertHouseholdInScope, type AccessScope } from '../../access-scope.js';
import type { MemberSpendingRow, UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { ratio, todayIn } from '../../support.js';
import { memberViews, type MemberView } from './member-view.js';

export const MAX_SPENDING_MONTHS = 24;

export interface MemberAmount {
  readonly userId: string;
  readonly paidCents: number;
}

export interface SpendingByMember {
  readonly householdId: string;
  readonly from: YearMonth;
  readonly to: YearMonth;
  readonly period: Period;
  readonly totalCents: number;
  readonly count: number;
  readonly members: (MemberView & { paidCents: number; share: number; count: number })[];
  readonly byCategory: { category: Category; totalCents: number; members: MemberAmount[] }[];
  readonly byMonth: {
    month: YearMonth;
    monthStatus: MonthStatus;
    totalCents: number;
    members: MemberAmount[];
  }[];
}

/**
 * "Gastos por pessoa": soma por `paid_by` **só** das despesas do casal (nunca pessoais),
 * no período e opcionalmente numa categoria. Acertos não entram (não são gastos). Cada mês é
 * contado pela regra dele: o corrente até hoje; os futuros com o que já está lançado.
 */
export class GetHouseholdSpendingByMember {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    householdId: string,
    input: { from?: string | undefined; to?: string | undefined; categoryId?: string | undefined },
  ): Promise<SpendingByMember> {
    assertHouseholdInScope(scope, householdId);
    const today = todayIn(this.clock);
    const to = input.to ? YearMonth.parse(input.to, 'to') : today.yearMonth;
    const from = input.from ? YearMonth.parse(input.from, 'from') : to;
    const span = from.spanTo(to);
    if (span < 1 || span > MAX_SPENDING_MONTHS) {
      throw ValidationError.field('from', `Período de 1 a ${MAX_SPENDING_MONTHS} meses`);
    }
    const period = Period.between(from.firstDay, Period.monthToDate(to, today).end);
    const ranges = Period.counted(from, to, today);

    return await this.uow.run(scope, async ({ households, queries, categories }) => {
      const entry = await households.findWithNames(scope, householdId);
      if (!entry?.household.isMember(scope.userId)) throw new NotFoundError('Casal');
      // Períodos disjuntos por mês: as linhas (agrupadas por mês) só se concatenam.
      const rows: MemberSpendingRow[] = [];
      for (const range of ranges) {
        rows.push(...(await queries.spendingByMember(scope, householdId, range, input.categoryId)));
      }
      const catById = new Map(
        (await categories.listByContext(scope, { kind: 'household', householdId })).map((c) => [
          c.id,
          c,
        ]),
      );
      const views = memberViews(entry, scope);
      const memberIds = views.map((m) => m.userId);
      const amounts = (pick: (r: (typeof rows)[number]) => boolean): MemberAmount[] =>
        memberIds.map((userId) => ({
          userId,
          paidCents: rows
            .filter((r) => r.paidByUserId === userId && pick(r))
            .reduce((s, r) => s + r.totalCents, 0),
        }));

      const totalCents = rows.reduce((s, r) => s + r.totalCents, 0);
      const members = views.map((m) => {
        const mine = rows.filter((r) => r.paidByUserId === m.userId);
        const paidCents = mine.reduce((s, r) => s + r.totalCents, 0);
        return {
          ...m,
          paidCents,
          share: ratio(paidCents, totalCents),
          count: mine.reduce((s, r) => s + r.count, 0),
        };
      });

      const byCategory = [...new Set(rows.map((r) => r.categoryId))]
        .flatMap((categoryId) => {
          const category = catById.get(categoryId);
          if (!category) return [];
          const ms = amounts((r) => r.categoryId === categoryId);
          return [{ category, totalCents: ms.reduce((s, m) => s + m.paidCents, 0), members: ms }];
        })
        .sort((a, b) => b.totalCents - a.totalCents);

      const byMonth = Array.from({ length: span }, (_, i) => {
        const month = from.addMonths(i);
        const ms = amounts((r) => r.month === month.toString());
        return {
          month,
          monthStatus: month.statusAt(today),
          totalCents: ms.reduce((s, m) => s + m.paidCents, 0),
          members: ms,
        };
      });

      return {
        householdId,
        from,
        to,
        period,
        totalCents,
        count: rows.reduce((s, r) => s + r.count, 0),
        members,
        byCategory,
        byMonth,
      };
    });
  }
}
