import {
  PersonalToken,
  formatPersonalToken,
  type TokenScope,
} from '../../../domain/personal-token.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock, IdGenerator, SecretGenerator } from '../../ports/system.js';

/** Token pessoal para o MCP (ADR 0005). O segredo é devolvido uma única vez. */
export class CreatePersonalToken {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly secrets: SecretGenerator,
  ) {}

  async execute(
    scope: AccessScope,
    input: { name: string; scopes: readonly TokenScope[]; expiresInDays?: number | undefined },
  ): Promise<{ token: PersonalToken; secret: string }> {
    const prefix = this.secrets.randomAlphanumeric(8);
    const secret = this.secrets.randomToken();
    const token = PersonalToken.create({
      id: this.ids.next(),
      userId: scope.userId,
      name: input.name,
      prefix,
      tokenHash: this.secrets.sha256Hex(secret),
      scopes: input.scopes,
      now: this.clock.now(),
      ...(input.expiresInDays !== undefined ? { expiresInDays: input.expiresInDays } : {}),
    });
    return await this.uow.run(scope, async ({ tokens }) => {
      await tokens.insert(scope, token);
      return { token, secret: formatPersonalToken(prefix, secret) };
    });
  }
}
