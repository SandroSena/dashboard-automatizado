import type { FinancialContext } from '../../../domain/context.js';
import {
  summarizeRecurring,
  type RecurringMonthlySummary,
} from '../../../domain/recurring-expense.js';
import type { AccessScope } from '../../access-scope.js';
import type { RecurringStatusFilter, UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { resolveContext, todayIn } from '../../support.js';
import { withRecurringCategories, type RecurringView } from './recurring-view.js';

export interface ListRecurringExpensesInput {
  /** `all` = pessoais + casais ativos do usuário. */
  readonly context: 'all' | 'personal' | 'household';
  readonly householdId?: string | undefined;
  readonly status: RecurringStatusFilter;
}

export interface ListRecurringExpensesResult {
  readonly items: RecurringView[];
  /** Total mensal dos ativos já iniciados e, no casal, a parte de quem pergunta. */
  readonly summary: RecurringMonthlySummary;
}

/** Recorrentes visíveis ao scope (casal fora dele → 404) + resumo mensal. */
export class ListRecurringExpenses {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: ListRecurringExpensesInput,
  ): Promise<ListRecurringExpensesResult> {
    const context: FinancialContext | undefined =
      input.context === 'all'
        ? undefined
        : resolveContext(scope, { context: input.context, householdId: input.householdId });
    const today = todayIn(this.clock);
    return await this.uow.run(scope, async (repos) => {
      const list = await repos.recurring.list(scope, {
        ...(context ? { context } : {}),
        status: input.status,
      });
      return {
        items: await withRecurringCategories(repos, scope, list),
        summary: summarizeRecurring(list, {
          today,
          viewerUserId: scope.userId,
          householdView: context?.kind === 'household',
        }),
      };
    });
  }
}
