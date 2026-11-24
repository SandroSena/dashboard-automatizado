import type { Settlement } from '../../../domain/settlement.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import { requireHousehold } from '../../support.js';

/** Histórico de acertos (inclusive com ex-membros), mais recente primeiro. */
export class ListSettlements {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope, householdId: string): Promise<Settlement[]> {
    return await this.uow.run(scope, async (repos) => {
      await requireHousehold(repos, scope, householdId);
      return repos.settlements.listByHousehold(scope, householdId);
    });
  }
}
