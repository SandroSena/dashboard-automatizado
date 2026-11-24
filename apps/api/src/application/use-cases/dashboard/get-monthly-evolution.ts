import type { FinancialContext } from '../../../domain/context.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { resolveContext, resolveMonth, todayIn, type ContextInput } from '../../support.js';
import { monthlySeries, type MonthlyPoint } from './month-window.js';

export const EVOLUTION_MONTHS = 12;

export interface MonthlySeries {
  readonly context: FinancialContext;
  readonly months: MonthlyPoint[];
}

/** Evolução de 12 meses terminando no mês pedido (opcionalmente de uma categoria). */
export class GetMonthlyEvolution {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: ContextInput & { month?: string | undefined; categoryId?: string | undefined },
  ): Promise<MonthlySeries> {
    const context = resolveContext(scope, input);
    const last = resolveMonth(input.month, this.clock);
    const today = todayIn(this.clock);
    return await this.uow.run(scope, async ({ queries }) => ({
      context,
      months: await monthlySeries(queries, scope, context, {
        last,
        count: EVOLUTION_MONTHS,
        today,
        categoryId: input.categoryId,
      }),
    }));
  }
}
