import type { FinancialContext } from '../../../domain/context.js';
import { Money } from '../../../domain/money.js';
import type { Transaction } from '../../../domain/transaction.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { requireHousehold, resolveContext, todayIn, type ContextInput } from '../../support.js';

/** Quantas parcelas aparecem na lista e quantos meses no máximo entram na série. */
export const UPCOMING_INSTALLMENTS_LIMIT = 6;
export const UPCOMING_INSTALLMENTS_MAX_MONTHS = 12;

export interface UpcomingInstallments {
  readonly context: FinancialContext;
  /** Soma de **todas** as parcelas futuras. */
  readonly totalCents: number;
  /** Próximos meses com parcela (no máximo 12), em ordem. */
  readonly months: readonly { readonly month: string; readonly totalCents: number }[];
  /** As próximas parcelas por data (no máximo 6). */
  readonly items: readonly Transaction[];
}

/**
 * Próximas parcelas: despesas parceladas com data **depois de hoje** (São Paulo). Somas no
 * banco (por mês); o total é a soma de todos os meses futuros.
 */
export class GetUpcomingInstallments {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope, input: ContextInput): Promise<UpcomingInstallments> {
    const context = resolveContext(scope, input);
    const today = todayIn(this.clock);
    return await this.uow.run(scope, async (repos) => {
      if (context.kind === 'household') await requireHousehold(repos, scope, context.householdId);
      const byMonth = await repos.queries.upcomingInstallmentsByMonth(scope, context, today);
      const items = await repos.queries.upcomingInstallments(
        scope,
        context,
        today,
        UPCOMING_INSTALLMENTS_LIMIT,
      );
      const total = Money.sum(byMonth.map((m) => Money.ofCents(m.totalCents)));
      return {
        context,
        totalCents: total.cents,
        months: byMonth.slice(0, UPCOMING_INSTALLMENTS_MAX_MONTHS),
        items,
      };
    });
  }
}
