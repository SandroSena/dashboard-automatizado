import { NotFoundError } from '../../../domain/errors.js';
import { assertHouseholdInScope, type AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import { memberViews, type MemberView } from './member-view.js';

/** Membros ativos e ex-membros (`former`), na ordem de entrada (cor fixa). */
export class ListHouseholdMembers {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope, householdId: string): Promise<MemberView[]> {
    assertHouseholdInScope(scope, householdId);
    return await this.uow.run(scope, async ({ households }) => {
      const entry = await households.findWithNames(scope, householdId);
      if (!entry?.household.isMember(scope.userId)) throw new NotFoundError('Casal');
      return memberViews(entry, scope);
    });
  }
}
