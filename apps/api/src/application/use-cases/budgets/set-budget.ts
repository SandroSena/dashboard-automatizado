import { Budget } from '../../../domain/budget.js';
import { YearMonth } from '../../../domain/civil-date.js';
import { NotFoundError, ValidationError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { IdGenerator } from '../../ports/system.js';
import { requireHousehold, resolveContext, type ContextInput } from '../../support.js';
import type { BudgetView } from './list-budgets.js';

export interface SetBudgetInput extends ContextInput {
  readonly categoryId: string;
  readonly month: string;
  readonly amountCents: number;
}

/** Upsert do orçamento da categoria no mês. */
export class SetBudget {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
  ) {}

  async execute(scope: AccessScope, input: SetBudgetInput): Promise<BudgetView> {
    const context = resolveContext(scope, input);
    const month = YearMonth.parse(input.month);
    return await this.uow.run(scope, async (repos) => {
      if (context.kind === 'household') await requireHousehold(repos, scope, context.householdId);
      const category = await repos.categories.findById(scope, input.categoryId);
      if (!category) throw new NotFoundError('Categoria');
      if (category.isArchived) throw ValidationError.field('categoryId', 'Categoria arquivada');
      const budget = Budget.create({
        id: this.ids.next(),
        context,
        category,
        month,
        amountCents: input.amountCents,
      });
      return { budget: await repos.budgets.upsert(scope, budget), category };
    });
  }
}
