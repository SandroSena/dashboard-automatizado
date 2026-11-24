import { ConflictError } from '../../../domain/errors.js';
import { Invite } from '../../../domain/invite.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock, IdGenerator, SecretGenerator } from '../../ports/system.js';
import { requireHousehold } from '../../support.js';

export interface CreatedInvite {
  readonly invite: Invite;
  /** Token em claro (256 bits) — mostrado uma única vez; só o hash é guardado. */
  readonly token: string;
}

/** Gera o link de convite do casal (e-mail opcional restringe quem pode aceitar). */
export class InviteToHousehold {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly secrets: SecretGenerator,
  ) {}

  async execute(
    scope: AccessScope,
    householdId: string,
    input: { email?: string | undefined },
  ): Promise<CreatedInvite> {
    return await this.uow.run(scope, async (repos) => {
      const household = await requireHousehold(repos, scope, householdId);
      if (household.isFull()) throw new ConflictError('Este casal já tem dois membros');
      const token = this.secrets.randomToken();
      const invite = Invite.create({
        id: this.ids.next(),
        householdId,
        invitedByUserId: scope.userId,
        tokenHash: this.secrets.sha256Hex(token),
        email: input.email ?? null,
        now: this.clock.now(),
      });
      await repos.invites.insert(scope, invite);
      return { invite, token };
    });
  }
}
