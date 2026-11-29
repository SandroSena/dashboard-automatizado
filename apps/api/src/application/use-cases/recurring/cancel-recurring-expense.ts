import { NotFoundError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { withRecurringCategories, type RecurringView } from './recurring-view.js';

/**
 * Cancela um recorrente: para as cobranças futuras e mantém os lançamentos já gerados.
 * Idempotente (cancelar de novo devolve o mesmo, com a data original). Sem "reativar" no v1.
 */
export class CancelRecurringExpense {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope, id: string): Promise<RecurringView> {
    return await this.uow.run(scope, async (repos) => {
      const current = await repos.recurring.lockById(scope, id);
      if (!current) throw new NotFoundError('Recorrente');
      const canceled = current.cancel(this.clock.now());
      if (canceled !== current) await repos.recurring.save(scope, canceled);
      const [view] = await withRecurringCategories(repos, scope, [canceled]);
      if (!view) throw new NotFoundError('Recorrente');
      return view;
    });
  }
}
