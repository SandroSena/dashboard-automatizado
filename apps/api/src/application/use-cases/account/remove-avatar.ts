import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';

/** Remove a foto de perfil do usuário do scope. Idempotente. */
export class RemoveAvatar {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope): Promise<void> {
    await this.uow.run(scope, ({ avatars }) => avatars.delete(scope));
  }
}
