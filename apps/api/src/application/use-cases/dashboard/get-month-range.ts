import type { YearMonth } from '../../../domain/civil-date.js';
import type { FinancialContext } from '../../../domain/context.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { resolveContext, todayIn } from '../../support.js';

/** Mesmo limite do contrato (`MONTH_SELECTOR_MAX_FUTURE_MONTHS`). */
export const MONTH_SELECTOR_MAX_FUTURE_MONTHS = 24;

export interface MonthRangeInput {
  /** `all` = pessoal + casais ativos do scope. */
  readonly context: 'all' | 'personal' | 'household';
  readonly householdId?: string | undefined;
}

export interface MonthRange {
  /** `undefined` = todos os contextos do scope. */
  readonly context: FinancialContext | undefined;
  readonly currentMonth: YearMonth;
  readonly firstMonth: YearMonth | null;
  readonly lastMonth: YearMonth | null;
  /** Até onde o seletor vai: max(corrente, último) limitado a corrente + 24. */
  readonly maxSelectableMonth: YearMonth;
}

/**
 * Até onde vai o seletor de mês: primeiro e último mês com lançamento visível ao usuário no
 * contexto (pessoais só dele; casal só se for membro ativo — fora do scope → 404).
 */
export class GetMonthRange {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope, input: MonthRangeInput): Promise<MonthRange> {
    const context =
      input.context === 'all'
        ? undefined
        : resolveContext(scope, { context: input.context, householdId: input.householdId });
    const currentMonth = todayIn(this.clock).yearMonth;
    return await this.uow.run(scope, async ({ queries }) => {
      const range = await queries.dateRange(scope, context);
      const lastMonth = range.last?.yearMonth ?? null;
      const cap = currentMonth.addMonths(MONTH_SELECTOR_MAX_FUTURE_MONTHS);
      const wanted = lastMonth && lastMonth.compare(currentMonth) > 0 ? lastMonth : currentMonth;
      return {
        context,
        currentMonth,
        firstMonth: range.first?.yearMonth ?? null,
        lastMonth,
        maxSelectableMonth: wanted.compare(cap) > 0 ? cap : wanted,
      };
    });
  }
}
