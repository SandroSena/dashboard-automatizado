import { NotFoundError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';

/** Numa série parcelada: `this` = só esta parcela; `following` = esta e as próximas. */
export type DeleteScope = 'this' | 'following';

export class DeleteTransaction {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope, id: string, mode: DeleteScope = 'this'): Promise<string[]> {
    return await this.uow.run(scope, async (repos) => {
      const current = await repos.transactions.findById(scope, id);
      if (!current) throw new NotFoundError('Lançamento');
      const installment = current.props.installment;
      if (current.context.kind === 'household') {
        // Só membro ativo altera o casal (o scope já garante; mantém a regra explícita).
        if (!scope.householdIds.includes(current.context.householdId)) {
          throw new NotFoundError('Lançamento');
        }
      }
      const ids =
        mode === 'following' && installment
          ? (
              await repos.transactions.listInstallments(
                scope,
                installment.groupId,
                installment.number,
              )
            ).map((t) => t.id)
          : [current.id];
      return repos.transactions.deleteMany(scope, ids);
    });
  }
}
