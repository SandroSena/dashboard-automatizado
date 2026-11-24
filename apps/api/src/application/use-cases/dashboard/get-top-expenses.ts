import type { FinancialContext } from '../../../domain/context.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { resolveContext, resolveMonth, todayIn, type ContextInput } from '../../support.js';
import { withCategories, type TransactionView } from '../transactions/transaction-view.js';
import { monthWindow, type MonthWindow } from './month-window.js';

export interface TopExpenses extends MonthWindow {
  readonly context: FinancialContext;
  readonly items: TransactionView[];
}

/** Maiores despesas do mês. */
export class GetTopExpenses {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: ContextInput & { month?: string | undefined; limit: number },
  ): Promise<TopExpenses> {
    const context = resolveContext(scope, input);
    const window = monthWindow(resolveMonth(input.month, this.clock), todayIn(this.clock));
    return await this.uow.run(scope, async (repos) => {
      const rows = await repos.queries.topExpenses(scope, context, window.period, input.limit);
      return { context, ...window, items: await withCategories(repos, scope, rows) };
    });
  }
}
