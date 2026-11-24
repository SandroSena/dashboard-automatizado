import { ConflictError, NotFoundError, ValidationError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';

/**
 * Excluir conta: confirmação pelo e-mail digitado; exige não ser membro ativo de nenhum casal
 * (sair antes, com saldo zerado). Apaga todos os dados pessoais e anonimiza o usuário
 * ("Ex-membro", sem e-mail/senha), mantido só para o histórico do casal.
 */
export class DeleteAccount {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope, input: { confirmEmail: string }): Promise<void> {
    await this.uow.run(scope, async ({ users, households, account }) => {
      const profile = await users.findProfile(scope);
      if (!profile) throw new NotFoundError('Usuário');
      if (profile.email !== input.confirmEmail.trim().toLowerCase()) {
        throw ValidationError.field('confirmEmail', 'O e-mail digitado não confere');
      }
      const active = (await households.listForScope(scope)).filter(({ household }) =>
        household.isMember(scope.userId),
      );
      if (active.length > 0) {
        throw new ConflictError('Saia dos seus casais antes de excluir a conta.', {
          reason: 'active_households',
          households: active.map(({ household }) => ({ id: household.id, name: household.name })),
        });
      }
      await account.deletePersonalDataAndAnonymize(scope, this.clock.now());
    });
  }
}
