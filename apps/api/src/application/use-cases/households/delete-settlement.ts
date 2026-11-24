import { NotFoundError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import { requireHousehold } from '../../support.js';

export class DeleteSettlement {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope, householdId: string, settlementId: string): Promise<void> {
    await this.uow.run(scope, async (repos) => {
      await requireHousehold(repos, scope, householdId);
      if (!(await repos.settlements.delete(scope, householdId, settlementId))) {
        throw new NotFoundError('Acerto');
      }
    });
  }
}
