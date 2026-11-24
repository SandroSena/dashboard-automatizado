import { ConflictError, NotFoundError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import { assertNoOtherActiveHousehold } from './one-household.js';
import type { Clock, SecretGenerator } from '../../ports/system.js';

/**
 * Entra no casal pelo link (`withInviteScope`): uso único, não expirado, e-mail confere quando
 * definido, casal com vaga e não encerrado. Também roda logo após o cadastro por convite.
 */
export class AcceptInvite {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly secrets: SecretGenerator,
  ) {}

  async execute(scope: AccessScope, input: { token: string }): Promise<{ householdId: string }> {
    const tokenHash = this.secrets.sha256Hex(input.token);
    const now = this.clock.now();
    const target = await this.uow.runInvite(
      { tokenHash },
      async (r) => (await r.findInvite())?.householdId,
    );
    // Um casal ativo por pessoa (o mesmo casal cai em "Você já faz parte deste casal").
    await assertNoOtherActiveHousehold(this.uow, scope, target);
    return await this.uow.runInvite({ tokenHash, userId: scope.userId }, async (repos) => {
      const invite = await repos.findInvite();
      if (!invite) throw new NotFoundError('Convite');
      const email = await repos.findUserEmail(scope.userId);
      if (!email) throw new NotFoundError('Usuário');
      const accepted = invite.accept({ userId: scope.userId, email, now });
      const household = await repos.findHousehold(invite.householdId);
      if (!household) throw new ConflictError('Este convite não é mais válido');
      const returning = household.isFormerMember(scope.userId);
      household.addMember(scope.userId, now); // valida vaga, já membro, casal encerrado
      // Entrar antes de marcar: as políticas exigem convite ainda pendente. Ex-membro volta
      // reativando a mesma participação (cor original; o acerto recomeça na reentrada).
      if (returning) await repos.rejoin(household.id, scope.userId);
      else await repos.join(household.id, scope.userId);
      if (!(await repos.markAccepted(accepted))) {
        throw new ConflictError('Este convite já foi usado');
      }
      return { householdId: household.id };
    });
  }
}
