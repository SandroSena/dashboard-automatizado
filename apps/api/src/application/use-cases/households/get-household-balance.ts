import { NotFoundError } from '../../../domain/errors.js';
import { assertHouseholdInScope, type AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { todayIn } from '../../support.js';
import { computeHouseholdBalance, type MemberBalance } from './household-balance.js';
import { memberViews, type MemberView } from './member-view.js';

export interface HouseholdBalance {
  readonly householdId: string;
  readonly status: 'settled' | 'owed';
  readonly debtorUserId: string | null;
  readonly creditorUserId: string | null;
  readonly amountCents: number;
  /** Do ponto de vista de quem vê: o front escreve "Laura deve R$ X para você". */
  readonly viewerRole: 'debtor' | 'creditor' | 'none';
  readonly since: Date | null;
  readonly members: (MemberView & MemberBalance)[];
}

/** Saldo do acerto: acumulado, só com despesas até hoje (São Paulo — ADR 0024). */
export class GetHouseholdBalance {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope, householdId: string): Promise<HouseholdBalance> {
    assertHouseholdInScope(scope, householdId);
    const today = todayIn(this.clock);
    return await this.uow.run(scope, async (repos) => {
      const entry = await repos.households.findWithNames(scope, householdId);
      if (!entry?.household.isMember(scope.userId)) throw new NotFoundError('Casal');
      const result = await computeHouseholdBalance(repos, scope, entry.household, today);
      const views = new Map(memberViews(entry, scope).map((m) => [m.userId, m]));
      const b = result.balance;
      return {
        householdId,
        status: b.status,
        debtorUserId: b.status === 'owed' ? b.debtorUserId : null,
        creditorUserId: b.status === 'owed' ? b.creditorUserId : null,
        amountCents: b.status === 'owed' ? b.amount.cents : 0,
        viewerRole:
          b.status !== 'owed'
            ? 'none'
            : b.debtorUserId === scope.userId
              ? 'debtor'
              : b.creditorUserId === scope.userId
                ? 'creditor'
                : 'none',
        since: result.since,
        members: result.members.flatMap((m) => {
          const view = views.get(m.userId);
          return view ? [{ ...view, ...m }] : [];
        }),
      };
    });
  }
}
