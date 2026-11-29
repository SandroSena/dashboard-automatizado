import { CivilDate } from '../../../domain/civil-date.js';
import { StartingBalance } from '../../../domain/starting-balance.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { todayIn } from '../../support.js';

/** Ponto de partida do usuário do scope (`null` = não definido). ADR 0028. */
export class GetStartingBalance {
  constructor(private readonly uow: UnitOfWork) {}

  execute(scope: AccessScope): Promise<StartingBalance | null> {
    return this.uow.run(scope, ({ startingBalance }) => startingBalance.find(scope));
  }
}

export interface SetStartingBalanceInput {
  /** `YYYY-MM-DD` — o valor vale para o fim deste dia; até hoje (São Paulo). */
  readonly date: string;
  /** Com sinal (negativo = "estava devendo"). */
  readonly amountCents: number;
}

/**
 * Define (cria ou substitui) o ponto de partida — Preferências. Sempre do próprio usuário: o dono
 * vem do scope, nunca do cliente.
 */
export class SetStartingBalance {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope, input: SetStartingBalanceInput): Promise<StartingBalance> {
    const sb = StartingBalance.create({
      ownerId: scope.userId,
      date: CivilDate.parse(input.date, 'date'),
      amountCents: input.amountCents,
      today: todayIn(this.clock),
      now: this.clock.now(),
    });
    return await this.uow.run(scope, ({ startingBalance }) => startingBalance.save(scope, sb));
  }
}

/** Remove o ponto de partida (o status volta a começar em zero). Idempotente. */
export class DeleteStartingBalance {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope): Promise<void> {
    await this.uow.run(scope, ({ startingBalance }) => startingBalance.delete(scope));
  }
}
