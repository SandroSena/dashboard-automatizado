import type { CivilDate } from '../../../domain/civil-date.js';
import type { Household } from '../../../domain/household.js';
import {
  computeMemberBalancesFromAggregates,
  summarizeBalance,
  type BalanceView,
} from '../../../domain/household-balance.js';
import { Money } from '../../../domain/money.js';
import type { AccessScope } from '../../access-scope.js';
import type { ScopedRepositories } from '../../ports/repositories.js';

export interface MemberBalance {
  readonly userId: string;
  readonly paidCents: number;
  readonly shareCents: number;
  readonly settlementsPaidCents: number;
  readonly settlementsReceivedCents: number;
  readonly netCents: number;
}

export interface HouseholdBalanceResult {
  readonly balance: BalanceView;
  readonly since: Date | null;
  readonly members: MemberBalance[];
}

/**
 * Saldo acumulado do acerto vigente (ADR 0011): desde a saída mais recente de um membro
 * (quando o saldo estava zerado) ou desde o início. Só despesas com data **até hoje** entram
 * (ADR 0024): parcela ou despesa avulsa com data futura só conta quando a data chegar.
 * Calculado a partir de somas no banco.
 */
export async function computeHouseholdBalance(
  repos: ScopedRepositories,
  scope: AccessScope,
  household: Household,
  today: CivilDate,
): Promise<HouseholdBalanceResult> {
  const since = household.balanceEpoch;
  const totals = await repos.queries.balanceTotals(scope, household.id, since, today);
  const active = household.activeMembers.map((m) => m.userId);

  const sumSettlements = (userId: string, side: 'fromUserId' | 'toUserId'): number =>
    totals.settlements.filter((s) => s[side] === userId).reduce((t, s) => t + s.amount.cents, 0);

  const net =
    active.length === 2
      ? computeMemberBalancesFromAggregates(active, {
          advancedByPayer: totals.advancedByPayer,
          settlements: totals.settlements,
        })
      : new Map(active.map((id) => [id, Money.ZERO]));

  const members = active.map((userId) => {
    const paid = totals.paidByPayer.get(userId)?.cents ?? 0;
    const advancedBySelf = totals.advancedByPayer.get(userId)?.cents ?? 0;
    const advancedByOthers = [...totals.advancedByPayer.entries()]
      .filter(([payer]) => payer !== userId)
      .reduce((t, [, m]) => t + m.cents, 0);
    return {
      userId,
      paidCents: paid,
      shareCents: paid - advancedBySelf + advancedByOthers,
      settlementsPaidCents: sumSettlements(userId, 'fromUserId'),
      settlementsReceivedCents: sumSettlements(userId, 'toUserId'),
      netCents: net.get(userId)?.cents ?? 0,
    };
  });

  return { balance: summarizeBalance(net), since, members };
}
