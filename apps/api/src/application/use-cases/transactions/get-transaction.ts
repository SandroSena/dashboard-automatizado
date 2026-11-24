import { NotFoundError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import { withCategories, type TransactionView } from './transaction-view.js';

export class GetTransaction {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope, id: string): Promise<TransactionView> {
    return await this.uow.run(scope, async (repos) => {
      const found = await repos.transactions.findById(scope, id);
      if (!found) throw new NotFoundError('Lançamento');
      const [view] = await withCategories(repos, scope, [found]);
      if (!view) throw new NotFoundError('Lançamento');
      return view;
    });
  }
}
