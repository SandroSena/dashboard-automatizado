import type { FinancialContext } from '../../../domain/context.js';
import type { Bank } from '../../../domain/transaction.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { ratio, resolveMonth, todayIn } from '../../support.js';
import { monthWindow, type MonthWindow } from './month-window.js';

export interface BankSpending {
  /** `null` = despesas pessoais antigas sem banco. */
  readonly bank: Bank | null;
  readonly totalCents: number;
  readonly count: number;
  readonly share: number;
}

export interface SpendingByBank extends MonthWindow {
  readonly context: FinancialContext;
  readonly totalCents: number;
  readonly items: BankSpending[];
}

/**
 * Despesas **pessoais** do mês por banco (maior primeiro), com fração do total. Banco só existe
 * no pessoal: nada do casal entra (nem a metade do consolidado). Mesma janela dos outros resumos
 * (mês corrente até hoje); acertos não são lançamentos, então nunca entram. Só do dono do scope.
 */
export class GetSpendingByBank {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: { month?: string | undefined },
  ): Promise<SpendingByBank> {
    const context: FinancialContext = { kind: 'personal', ownerId: scope.userId };
    const window = monthWindow(resolveMonth(input.month, this.clock), todayIn(this.clock));
    return await this.uow.run(scope, async ({ queries }) => {
      const rows = await queries.spendingByBank(scope, context, window.period);
      const totalCents = rows.reduce((s, r) => s + r.totalCents, 0);
      const items = rows
        .filter((r) => r.totalCents > 0)
        .map((r) => ({
          bank: r.bank,
          totalCents: r.totalCents,
          count: r.count,
          share: ratio(r.totalCents, totalCents),
        }));
      // Maior primeiro; empate: bancos antes de "sem banco", depois por chave (estável).
      items.sort(
        (a, b) =>
          b.totalCents - a.totalCents ||
          (a.bank === null ? 1 : 0) - (b.bank === null ? 1 : 0) ||
          (a.bank ?? '').localeCompare(b.bank ?? ''),
      );
      return { context, ...window, totalCents, items };
    });
  }
}
