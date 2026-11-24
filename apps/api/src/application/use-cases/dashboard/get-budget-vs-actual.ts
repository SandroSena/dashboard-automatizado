import type { BudgetStatus } from '../../../domain/budget.js';
import type { Category } from '../../../domain/category.js';
import type { FinancialContext } from '../../../domain/context.js';
import { Money } from '../../../domain/money.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { resolveContext, resolveMonth, todayIn, type ContextInput } from '../../support.js';
import { monthWindow, type MonthWindow } from './month-window.js';

export interface BudgetLine {
  readonly budgetId: string;
  readonly category: Category;
  readonly budgetCents: number;
  readonly spentCents: number;
  readonly remainingCents: number;
  readonly ratio: number;
  readonly status: BudgetStatus;
}

export interface BudgetVsActual extends MonthWindow {
  readonly context: FinancialContext;
  readonly totals: { budgetCents: number; spentCents: number };
  readonly items: BudgetLine[];
}

/** Orçado × realizado por categoria no mês; faixas ok / warning (80%) / over (> 100%). */
export class GetBudgetVsActual {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: ContextInput & { month?: string | undefined },
  ): Promise<BudgetVsActual> {
    const context = resolveContext(scope, input);
    const window = monthWindow(resolveMonth(input.month, this.clock), todayIn(this.clock));
    return await this.uow.run(scope, async ({ budgets, categories, queries }) => {
      const list = await budgets.listByMonth(scope, context, window.month);
      const spent = new Map(
        (await queries.spendingByCategory(scope, context, window.period)).map((r) => [
          r.categoryId,
          r.totalCents,
        ]),
      );
      const byId = new Map((await categories.listByContext(scope, context)).map((c) => [c.id, c]));
      const items: BudgetLine[] = list.flatMap((budget) => {
        const category = byId.get(budget.props.categoryId);
        if (!category) return [];
        const budgetCents = budget.props.amount.cents;
        const spentCents = spent.get(category.id) ?? 0;
        return [
          {
            budgetId: budget.props.id,
            category,
            budgetCents,
            spentCents,
            remainingCents: budgetCents - spentCents,
            ratio: spentCents / budgetCents,
            status: budget.statusFor(Money.ofCents(spentCents)),
          },
        ];
      });
      items.sort((a, b) => b.ratio - a.ratio);
      return {
        context,
        ...window,
        totals: {
          budgetCents: items.reduce((s, i) => s + i.budgetCents, 0),
          spentCents: items.reduce((s, i) => s + i.spentCents, 0),
        },
        items,
      };
    });
  }
}
