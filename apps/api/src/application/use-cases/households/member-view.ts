import type { HouseholdRole } from '../../../domain/household.js';
import type { AccessScope } from '../../access-scope.js';
import type { HouseholdWithNames } from '../../ports/repositories.js';

export interface MemberView {
  readonly userId: string;
  readonly displayName: string;
  readonly role: HouseholdRole;
  readonly joinedAt: Date;
  readonly leftAt: Date | null;
  /** Ordem de entrada (cor fixa), preservada para ex-membros. */
  readonly joinOrder: number;
  readonly isCurrentUser: boolean;
  readonly former: boolean;
  /** Versão da foto (`null` = sem foto ou não visível; ex-membro sempre `null`). */
  readonly avatarUpdatedAt: Date | null;
}

/** Membros (ativos e ex-membros) do ponto de vista de quem vê. */
export function memberViews(entry: HouseholdWithNames, scope: AccessScope): MemberView[] {
  return entry.household.members.map((m, i) => ({
    userId: m.userId,
    displayName: entry.displayNames.get(m.userId) ?? '',
    role: m.role,
    joinedAt: m.joinedAt,
    leftAt: m.leftAt ?? null,
    joinOrder: i + 1,
    isCurrentUser: m.userId === scope.userId,
    former: !entry.household.isMember(m.userId),
    avatarUpdatedAt: entry.household.isMember(m.userId)
      ? (entry.avatarVersions.get(m.userId) ?? null)
      : null,
  }));
}
