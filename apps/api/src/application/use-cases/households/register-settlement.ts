import { CivilDate } from '../../../domain/civil-date.js';
import { Settlement } from '../../../domain/settlement.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { IdGenerator } from '../../ports/system.js';
import { requireHousehold } from '../../support.js';

export interface RegisterSettlementInput {
  readonly fromUserId: string;
  readonly toUserId: string;
  readonly amountCents: number;
  readonly settledOn: string;
  readonly note?: string | undefined;
}

/** Acerto entre membros **ativos**: abate o saldo, não é gasto (ADR 0011). */
export class RegisterSettlement {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
  ) {}

  async execute(
    scope: AccessScope,
    householdId: string,
    input: RegisterSettlementInput,
  ): Promise<Settlement> {
    return await this.uow.run(scope, async (repos) => {
      const household = await requireHousehold(repos, scope, householdId);
      const settlement = Settlement.create({
        id: this.ids.next(),
        household,
        fromUserId: input.fromUserId,
        toUserId: input.toUserId,
        amountCents: input.amountCents,
        settledOn: CivilDate.parse(input.settledOn, 'settledOn'),
        note: input.note ?? null,
        createdByUserId: scope.userId,
      });
      await repos.settlements.insert(scope, settlement);
      return settlement;
    });
  }
}
