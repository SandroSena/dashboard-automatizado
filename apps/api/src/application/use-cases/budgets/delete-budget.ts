import { NotFoundError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';

export class DeleteBudget {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope, id: string): Promise<void> {
    await this.uow.run(scope, async ({ budgets }) => {
      if (!(await budgets.delete(scope, id))) throw new NotFoundError('Orçamento');
    });
  }
}
