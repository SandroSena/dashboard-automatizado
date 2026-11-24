import { NotFoundError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { OAuthConnectionRepository } from '../../ports/repositories.js';

/** Desconecta um aplicativo: consentimento e tokens apagados na hora; outra pessoa → 404. */
export class RevokeOAuthConnection {
  constructor(private readonly connections: OAuthConnectionRepository) {}

  async execute(scope: AccessScope, connectionId: string): Promise<void> {
    if (!(await this.connections.revoke(scope.userId, connectionId))) {
      throw new NotFoundError('Conexão');
    }
  }
}
