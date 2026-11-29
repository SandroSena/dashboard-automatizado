import { CivilDate } from '../../../domain/civil-date.js';
import type { FinancialContext } from '../../../domain/context.js';
import {
  installmentsBetween,
  nextInstallment,
  paidInstallmentCount,
  summarizeInstallmentPurchase,
  type InstallmentLine,
} from '../../../domain/installment-purchase.js';
import type { PaymentMethod, TransactionType } from '../../../domain/transaction.js';
import type { AccessScope } from '../../access-scope.js';
import type {
  BankFilter,
  InstallmentPurchaseFilter,
  UnitOfWork,
} from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { resolveContext, todayIn } from '../../support.js';
import type { InstallmentPurchaseView } from './get-installment-purchase.js';
import type { TransactionCursor } from './list-transactions.js';
import { withCategories } from './transaction-view.js';

export interface ListInstallmentPurchasesInput {
  readonly context: 'all' | 'personal' | 'household';
  readonly householdId?: string | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly categoryId?: string | undefined;
  readonly type?: TransactionType | undefined;
  readonly paymentMethod?: PaymentMethod | undefined;
  /** Banco; `none` = lançamentos antigos sem banco. */
  readonly bank?: BankFilter | undefined;
  readonly search?: string | undefined;
  /** Mesmo formato do cursor de lançamentos: `occurredOn` = data de ordenação, `id` = grupo. */
  readonly cursor?: TransactionCursor | undefined;
  readonly limit: number;
}

export interface InstallmentPurchaseRow extends InstallmentPurchaseView {
  readonly paidCount: number;
  /** Parcelas dentro do período pedido (vazio sem período). */
  readonly periodLines: readonly InstallmentLine[];
  readonly next: InstallmentLine | null;
}

export interface InstallmentPurchasePage {
  readonly items: readonly InstallmentPurchaseRow[];
  readonly nextCursor: TransactionCursor | null;
  readonly purchaseCount: number;
  /** Falta pagar de todas as compras de despesa do filtro (todas as páginas). */
  readonly remainingCentsTotal: number;
}

/**
 * Compras parceladas, uma linha por compra, com as mesmas regras de `GetInstallmentPurchase`
 * (total das parcelas existentes, hoje = já passou). Só o que o scope vê: pessoais do dono e
 * casais ativos (scope + RLS); casal fora do scope → 404.
 */
export class ListInstallmentPurchases {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: ListInstallmentPurchasesInput,
  ): Promise<InstallmentPurchasePage> {
    const context: FinancialContext | undefined =
      input.context === 'all'
        ? undefined
        : resolveContext(scope, { context: input.context, householdId: input.householdId });
    const from = input.from ? CivilDate.parse(input.from, 'from') : undefined;
    const to = input.to ? CivilDate.parse(input.to, 'to') : undefined;
    const filter: InstallmentPurchaseFilter = {
      ...(context ? { context } : {}),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      ...(input.categoryId ? { categoryId: input.categoryId } : {}),
      ...(input.type ? { type: input.type } : {}),
      ...(input.paymentMethod ? { paymentMethod: input.paymentMethod } : {}),
      ...(input.bank ? { bank: input.bank } : {}),
      ...(input.search ? { search: input.search } : {}),
    };
    const cursor = input.cursor
      ? {
          groupId: input.cursor.id,
          sortDate: CivilDate.parse(input.cursor.occurredOn, 'cursor'),
        }
      : undefined;
    const today = todayIn(this.clock);

    return await this.uow.run(scope, async (repos) => {
      const keys = await repos.transactions.listInstallmentPurchaseKeys(scope, {
        ...filter,
        ...(cursor ? { cursor } : {}),
        limit: input.limit + 1,
      });
      const page = keys.slice(0, input.limit);
      const parcels = await repos.transactions.listByInstallmentGroups(
        scope,
        page.map((k) => k.groupId),
      );
      const byGroup = new Map<string, (typeof parcels)[number][]>();
      for (const t of parcels) {
        const g = t.props.installment?.groupId;
        if (g) byGroup.set(g, [...(byGroup.get(g) ?? []), t]);
      }
      const purchases = page.flatMap((k) => {
        const list = byGroup.get(k.groupId);
        return list ? [summarizeInstallmentPurchase(list, today)] : [];
      });
      const views = await withCategories(
        repos,
        scope,
        purchases.map((p) => p.reference),
      );
      const totals = await repos.transactions.installmentPurchaseTotals(scope, filter, today);
      const last = page.at(-1);
      return {
        items: purchases.map((p, i) => {
          const category = views[i]?.category;
          if (!category) throw new Error('Categoria da compra fora do scope');
          return {
            ...p,
            category,
            paidCount: paidInstallmentCount(p),
            periodLines: installmentsBetween(p, from, to),
            next: nextInstallment(p),
          };
        }),
        nextCursor:
          keys.length > input.limit && last
            ? { occurredOn: last.sortDate.toString(), id: last.groupId }
            : null,
        purchaseCount: totals.count,
        remainingCentsTotal: totals.remainingExpenseCents,
      };
    });
  }
}
