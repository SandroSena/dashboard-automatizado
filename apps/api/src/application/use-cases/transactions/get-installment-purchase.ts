import type { Category } from '../../../domain/category.js';
import { NotFoundError } from '../../../domain/errors.js';
import {
  summarizeInstallmentPurchase,
  type InstallmentPurchase,
} from '../../../domain/installment-purchase.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { todayIn } from '../../support.js';
import { withCategories } from './transaction-view.js';

export interface InstallmentPurchaseView extends InstallmentPurchase {
  /** Categoria da parcela de referência. */
  readonly category: Category;
}

/**
 * Compra parcelada inteira (todas as parcelas do grupo visíveis ao scope), com total, já pago
 * (data ≤ hoje em São Paulo) e restante. Grupo de outra pessoa, de outro casal ou de casal do
 * qual o usuário saiu → 404 (o scope e o RLS só mostram pessoais do dono e casais ativos).
 */
export class GetInstallmentPurchase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope, groupId: string): Promise<InstallmentPurchaseView> {
    const today = todayIn(this.clock);
    return await this.uow.run(scope, async (repos) => {
      const parcels = await repos.transactions.listInstallments(scope, groupId, 1);
      if (parcels.length === 0) throw new NotFoundError('Parcelamento');
      const purchase = summarizeInstallmentPurchase(parcels, today);
      const [view] = await withCategories(repos, scope, [purchase.reference]);
      if (!view) throw new NotFoundError('Parcelamento');
      return { ...purchase, category: view.category };
    });
  }
}
