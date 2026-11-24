import type { Budget } from '../../../domain/budget.js';
import type { Category } from '../../../domain/category.js';
import type { YearMonth } from '../../../domain/civil-date.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { resolveContext, resolveMonth, type ContextInput } from '../../support.js';

export interface BudgetView {
  readonly budget: Budget;
  readonly category: Category;
}

export class ListBudgets {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: ContextInput & { month?: string | undefined },
  ): Promise<{ month: YearMonth; items: BudgetView[] }> {
    const context = resolveContext(scope, input);
    const month = resolveMonth(input.month, this.clock);
    return await this.uow.run(scope, async ({ budgets, categories }) => {
      const list = await budgets.listByMonth(scope, context, month);
      const byId = new Map((await categories.listByContext(scope, context)).map((c) => [c.id, c]));
      const items = list.flatMap((budget) => {
        const category = byId.get(budget.props.categoryId);
        return category ? [{ budget, category }] : [];
      });
      items.sort((a, b) => a.category.name.localeCompare(b.category.name, 'pt-BR'));
      return { month, items };
    });
  }
}
