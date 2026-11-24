import type { Category } from '../../../domain/category.js';
import type { FinancialContext } from '../../../domain/context.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { ratio, resolveContext, resolveMonth, todayIn, type ContextInput } from '../../support.js';
import { monthWindow, type MonthWindow } from './month-window.js';

export interface CategorySpending {
  readonly category: Category;
  readonly totalCents: number;
  readonly count: number;
  readonly share: number;
}

export interface SpendingByCategory extends MonthWindow {
  readonly context: FinancialContext;
  readonly totalCents: number;
  readonly items: CategorySpending[];
}

/** Gastos do mês por categoria (maior primeiro), com fração do total, cor e `system_key`. */
export class GetSpendingByCategory {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: ContextInput & { month?: string | undefined },
  ): Promise<SpendingByCategory> {
    const context = resolveContext(scope, input);
    const window = monthWindow(resolveMonth(input.month, this.clock), todayIn(this.clock));
    return await this.uow.run(scope, async ({ queries, categories }) => {
      const rows = await queries.spendingByCategory(scope, context, window.period);
      const byId = new Map((await categories.listByContext(scope, context)).map((c) => [c.id, c]));
      const totalCents = rows.reduce((s, r) => s + r.totalCents, 0);
      const items = rows.flatMap((r) => {
        const category = byId.get(r.categoryId);
        return category
          ? [
              {
                category,
                totalCents: r.totalCents,
                count: r.count,
                share: ratio(r.totalCents, totalCents),
              },
            ]
          : [];
      });
      items.sort((a, b) => b.totalCents - a.totalCents);
      return { context, ...window, totalCents, items };
    });
  }
}
