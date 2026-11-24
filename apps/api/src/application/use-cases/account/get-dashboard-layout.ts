import type { FinancialContext } from '../../../domain/context.js';
import type { AccessScope } from '../../access-scope.js';
import type { StoredLayout, UnitOfWork } from '../../ports/repositories.js';
import { requireHousehold, resolveContext, type ContextInput } from '../../support.js';

export class GetDashboardLayout {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(
    scope: AccessScope,
    input: ContextInput,
  ): Promise<{ context: FinancialContext; stored: StoredLayout | null }> {
    const context = resolveContext(scope, input);
    return await this.uow.run(scope, async (repos) => {
      if (context.kind === 'household') await requireHousehold(repos, scope, context.householdId);
      return { context, stored: await repos.layouts.find(scope, context) };
    });
  }
}
