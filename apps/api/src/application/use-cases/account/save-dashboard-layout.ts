import type { FinancialContext } from '../../../domain/context.js';
import type { AccessScope } from '../../access-scope.js';
import type { StoredLayout, UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { requireHousehold, resolveContext, type ContextInput } from '../../support.js';

/** Layout do dashboard por usuário e contexto (validado na borda pelo schema compartilhado). */
export class SaveDashboardLayout {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: ContextInput & { layout: Record<string, unknown> },
  ): Promise<{ context: FinancialContext; stored: StoredLayout }> {
    const context = resolveContext(scope, input);
    return await this.uow.run(scope, async (repos) => {
      if (context.kind === 'household') await requireHousehold(repos, scope, context.householdId);
      return {
        context,
        stored: await repos.layouts.save(scope, context, input.layout, this.clock.now()),
      };
    });
  }
}
