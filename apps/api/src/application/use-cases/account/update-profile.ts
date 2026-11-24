import { ValidationError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';

/** Preferências: nome de exibição (saudação e telas do casal). */
export class UpdateProfile {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope, input: { displayName: string }): Promise<void> {
    const displayName = input.displayName.trim();
    if (displayName.length < 1 || displayName.length > 60) {
      throw ValidationError.field('displayName', 'Nome deve ter entre 1 e 60 caracteres');
    }
    await this.uow.run(scope, ({ users }) => users.updateDisplayName(scope, displayName));
  }
}
