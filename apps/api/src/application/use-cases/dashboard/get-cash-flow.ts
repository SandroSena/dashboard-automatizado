import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { resolveContext, resolveMonth, todayIn, type ContextInput } from '../../support.js';
import type { MonthlySeries } from './get-monthly-evolution.js';
import { monthlySeries } from './month-window.js';

export const CASH_FLOW_MONTHS = 6;

/** Fluxo de caixa: receitas, despesas e saldo dos últimos 6 meses. */
export class GetCashFlow {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: ContextInput & { month?: string | undefined },
  ): Promise<MonthlySeries> {
    const context = resolveContext(scope, input);
    const last = resolveMonth(input.month, this.clock);
    const today = todayIn(this.clock);
    return await this.uow.run(scope, async ({ queries }) => ({
      context,
      months: await monthlySeries(queries, scope, context, {
        last,
        count: CASH_FLOW_MONTHS,
        today,
      }),
    }));
  }
}
