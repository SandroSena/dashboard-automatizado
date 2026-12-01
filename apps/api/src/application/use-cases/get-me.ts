import type { HouseholdRole } from '../../domain/household.js';
import { NotFoundError } from '../../domain/errors.js';
import type { AccessScope } from '../access-scope.js';
import type { UnitOfWork } from '../ports/repositories.js';
import { memberViews, type MemberView } from './households/member-view.js';

export type MeMemberView = MemberView;

export interface MeView {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  /** Versão da foto de perfil (`null` = sem foto). */
  readonly avatarUpdatedAt: Date | null;
  readonly dashboardHintDismissedAt: Date | null;
  readonly households: readonly {
    readonly id: string;
    readonly name: string;
    readonly role: HouseholdRole;
    readonly members: readonly MeMemberView[];
  }[];
}

/** Quem está na sessão + casais com membros na ordem de entrada (cor fixa por `joinOrder`). */
export class GetMe {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope): Promise<MeView> {
    return await this.uow.run(scope, async ({ users, households }) => {
      const profile = await users.findProfile(scope);
      if (!profile) throw new NotFoundError('Usuário');
      const list = await households.listForScope(scope);
      return {
        id: profile.id,
        email: profile.email,
        displayName: profile.displayName,
        avatarUpdatedAt: profile.avatarUpdatedAt,
        dashboardHintDismissedAt: profile.dashboardHintDismissedAt,
        households: list
          .filter(({ household }) => household.isMember(scope.userId))
          .map((entry) => {
            const members = memberViews(entry, scope);
            const me = members.find((m) => m.isCurrentUser);
            return {
              id: entry.household.id,
              name: entry.household.name,
              role: me?.role ?? 'member',
              members,
            };
          }),
      };
    });
  }
}
