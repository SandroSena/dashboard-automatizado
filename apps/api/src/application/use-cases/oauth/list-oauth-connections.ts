import type { AccessScope } from '../../access-scope.js';
import type { OAuthConnection, OAuthConnectionRepository } from '../../ports/repositories.js';

/** Conexões OAuth ativas do usuário (Configurações → "Conexões do Claude"). */
export class ListOAuthConnections {
  constructor(private readonly connections: OAuthConnectionRepository) {}

  execute(scope: AccessScope): Promise<OAuthConnection[]> {
    return this.connections.listForUser(scope.userId);
  }
}
