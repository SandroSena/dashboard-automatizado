import { NotFoundError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import { withRecurringCategories, type RecurringView } from './recurring-view.js';

/** Um recorrente visível ao scope (de outra pessoa / outro casal → 404). */
export class GetRecurringExpense {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope, id: string): Promise<RecurringView> {
    return await this.uow.run(scope, async (repos) => {
      const found = await repos.recurring.findById(scope, id);
      if (!found) throw new NotFoundError('Recorrente');
      const [view] = await withRecurringCategories(repos, scope, [found]);
      if (!view) throw new NotFoundError('Recorrente');
      return view;
    });
  }
}
