import { ConflictError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { requireHousehold } from '../../support.js';
import { computeHouseholdBalance } from './household-balance.js';

/**
 * Sair do casal: arquiva a participação (nunca apaga). Só com o saldo de quem sai **zerado**
 * (senão 409 com o valor e a direção). Quem sai perde todo acesso (RLS: só membros ativos);
 * o histórico fica para quem ficou. Sem membros ativos, o casal é arquivado.
 */
export class LeaveHousehold {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope, householdId: string): Promise<{ archived: boolean }> {
    return await this.uow.run(scope, async (repos) => {
      const household = await requireHousehold(repos, scope, householdId);
      const { balance } = await computeHouseholdBalance(repos, scope, household);
      if (
        balance.status === 'owed' &&
        (balance.debtorUserId === scope.userId || balance.creditorUserId === scope.userId)
      ) {
        const youOwe = balance.debtorUserId === scope.userId;
        throw new ConflictError(
          'Registre o acerto antes de sair: o saldo do casal precisa estar zerado.',
          {
            reason: 'balance_pending',
            amountCents: balance.amount.cents,
            direction: youOwe ? 'you_owe' : 'owed_to_you',
            counterpartUserId: youOwe ? balance.creditorUserId : balance.debtorUserId,
          },
        );
      }
      const now = this.clock.now();
      const updated = household.leave(scope.userId, now);
      await repos.households.saveLeave(scope, updated, scope.userId);
      return { archived: updated.archivedAt !== null };
    });
  }
}
