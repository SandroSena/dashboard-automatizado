import type { PersonalToken } from '../../../domain/personal-token.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';

export class ListPersonalTokens {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope): Promise<PersonalToken[]> {
    return await this.uow.run(scope, ({ tokens }) => tokens.listForUser(scope));
  }
}
