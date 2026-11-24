import { NotFoundError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';

/** Revogação imediata (o próximo uso do token responde 401). */
export class RevokePersonalToken {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope, id: string): Promise<void> {
    await this.uow.run(scope, async ({ tokens }) => {
      if (!(await tokens.revoke(scope, id, this.clock.now()))) throw new NotFoundError('Token');
    });
  }
}
