import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { AccessScope } from '../../application/access-scope.js';
import type {
  CategoryRepository,
  DashboardLayoutRepository,
  HouseholdRepository,
  HouseholdWithNames,
  InviteRepository,
  PersonalTokenRepository,
  ProfileChanges,
  StoredLayout,
  UserRepository,
} from '../../application/ports/repositories.js';
import type { IdGenerator } from '../../application/ports/system.js';
import type { Category } from '../../domain/category.js';
import type { FinancialContext } from '../../domain/context.js';
import { ConflictError } from '../../domain/errors.js';
import { Household, type HouseholdMember } from '../../domain/household.js';
import type { Invite } from '../../domain/invite.js';
import { PersonalToken, type TokenScope } from '../../domain/personal-token.js';
import type { DbTransaction } from '../db/client.js';
import {
  categories,
  dashboardLayouts,
  householdInvites,
  householdMembers,
  households,
  personalAccessTokens,
  recurringExpenses,
  transactions,
  userAvatars,
  users,
} from '../db/schema/index.js';
import {
  assertContext,
  contextColumns,
  contextWhere,
  duplicateCategoryName,
  mapConstraintErrors,
  scopeWhere,
  toCategory,
} from './mappers.js';

/** Regra "um casal ativo por pessoa" violada no banco (corrida entre requisições). */
export const alreadyInHousehold = (): Error =>
  new ConflictError('Você já participa de um casal.', undefined, 'already_in_household');

/** Nome exibido de conta excluída (linha anonimizada). */
export const DELETED_USER_NAME = 'Ex-membro';

export class DrizzleUserRepository implements UserRepository {
  constructor(private readonly tx: DbTransaction) {}

  async findProfile(scope: AccessScope) {
    const [row] = await this.tx
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        dashboardHintDismissedAt: users.dashboardHintDismissedAt,
        // Só a versão da foto (nunca o bytea).
        avatarUpdatedAt: userAvatars.updatedAt,
      })
      .from(users)
      .leftJoin(userAvatars, eq(userAvatars.userId, users.id))
      .where(and(eq(users.id, scope.userId), isNull(users.deletedAt)));
    return row?.email
      ? {
          id: row.id,
          email: row.email,
          displayName: row.displayName,
          dashboardHintDismissedAt: row.dashboardHintDismissedAt,
          avatarUpdatedAt: row.avatarUpdatedAt,
        }
      : null;
  }

  async updateProfile(scope: AccessScope, changes: ProfileChanges, now: Date): Promise<void> {
    await this.tx
      .update(users)
      .set({
        ...(changes.displayName !== undefined ? { displayName: changes.displayName } : {}),
        // Mantém a 1ª vez que a dica foi dispensada.
        ...(changes.dashboardHintDismissedAt
          ? {
              dashboardHintDismissedAt: sql`coalesce(${users.dashboardHintDismissedAt}, ${changes.dashboardHintDismissedAt})`,
            }
          : {}),
        updatedAt: now,
      })
      .where(and(eq(users.id, scope.userId), isNull(users.deletedAt)));
  }
}

export class DrizzleHouseholdRepository implements HouseholdRepository {
  constructor(private readonly tx: DbTransaction) {}

  private async load(scope: AccessScope, ids: readonly string[]): Promise<HouseholdWithNames[]> {
    // Filtro explícito pelo scope (1ª camada) — o RLS é a 2ª.
    const allowed = ids.filter((id) => scope.householdIds.includes(id));
    if (allowed.length === 0) return [];
    const rows = await this.tx
      .select({
        id: households.id,
        name: households.name,
        createdAt: households.createdAt,
        archivedAt: households.archivedAt,
        userId: householdMembers.userId,
        role: householdMembers.role,
        joinedAt: householdMembers.joinedAt,
        leftAt: householdMembers.leftAt,
        rejoinedAt: householdMembers.rejoinedAt,
        displayName: users.displayName,
        // Versão da foto: o RLS de user_avatars só mostra a do próprio e de membros ativos de um
        // casal em comum (ex-membro → null). Nunca o bytea.
        avatarUpdatedAt: userAvatars.updatedAt,
      })
      .from(households)
      .innerJoin(householdMembers, eq(householdMembers.householdId, households.id))
      .innerJoin(users, eq(users.id, householdMembers.userId))
      .leftJoin(userAvatars, eq(userAvatars.userId, householdMembers.userId))
      .where(inArray(households.id, allowed))
      .orderBy(asc(households.createdAt), asc(householdMembers.joinedAt));

    const grouped = new Map<
      string,
      {
        name: string;
        createdAt: Date;
        archivedAt: Date | null;
        members: HouseholdMember[];
        names: Map<string, string>;
        avatars: Map<string, Date>;
      }
    >();
    for (const r of rows) {
      let g = grouped.get(r.id);
      if (!g) {
        g = {
          name: r.name,
          createdAt: r.createdAt,
          archivedAt: r.archivedAt,
          members: [],
          names: new Map(),
          avatars: new Map(),
        };
        grouped.set(r.id, g);
      }
      g.members.push({
        userId: r.userId,
        role: r.role,
        joinedAt: r.joinedAt,
        leftAt: r.leftAt,
        rejoinedAt: r.rejoinedAt,
      });
      g.names.set(r.userId, r.displayName);
      if (r.avatarUpdatedAt && !r.leftAt) g.avatars.set(r.userId, r.avatarUpdatedAt);
    }
    return [...grouped.entries()]
      .map(([id, g]) => ({
        household: Household.restore({
          id,
          name: g.name,
          createdAt: g.createdAt,
          archivedAt: g.archivedAt,
          members: g.members,
        }),
        displayNames: g.names,
        avatarVersions: g.avatars,
      }))
      .filter(({ household }) => household.isMember(scope.userId) && !household.archivedAt);
  }

  listForScope(scope: AccessScope): Promise<HouseholdWithNames[]> {
    return this.load(scope, scope.householdIds);
  }

  async findById(scope: AccessScope, householdId: string): Promise<Household | null> {
    return (await this.findWithNames(scope, householdId))?.household ?? null;
  }

  async findWithNames(scope: AccessScope, householdId: string) {
    const [found] = await this.load(scope, [householdId]);
    return found ?? null;
  }

  async create(scope: AccessScope, household: Household): Promise<void> {
    const owner = household.members[0];
    if (owner?.userId !== scope.userId) throw new Error('Casal precisa ser criado pelo usuário');
    // Sem RETURNING: a linha só fica visível (RLS) depois que o criador entra nela.
    // `created_at`/`joined_at` = now() do banco: a ordem de entrada (cor fixa), `left_at` e o
    // `created_at` dos lançamentos usam o mesmo relógio (sem depender do relógio da app).
    await this.tx.insert(households).values({
      id: household.id,
      name: household.name,
      createdByUserId: scope.userId,
    });
    await mapConstraintErrors(
      async () => {
        await this.tx.insert(householdMembers).values({
          householdId: household.id,
          userId: scope.userId,
          role: 'owner',
        });
      },
      { household_members_one_active_uq: alreadyInHousehold },
    );
  }

  async saveLeave(scope: AccessScope, household: Household, userId: string): Promise<void> {
    if (userId !== scope.userId || !scope.householdIds.includes(household.id)) {
      throw new Error('Só o próprio usuário sai do casal');
    }
    // Layout do casal é preferência pessoal de quem sai: apagado enquanto ainda é membro.
    await this.tx
      .delete(dashboardLayouts)
      .where(
        and(eq(dashboardLayouts.userId, userId), eq(dashboardLayouts.householdId, household.id)),
      );
    // `left_at` = now() do banco (mesmo relógio de `created_at`, que delimita o acerto vigente).
    await this.tx.execute(sql`select app.leave_household(${household.id}::uuid)`);
  }
}

export class DrizzleCategoryRepository implements CategoryRepository {
  constructor(
    private readonly tx: DbTransaction,
    private readonly ids: IdGenerator,
  ) {}

  async insertDefaults(
    scope: AccessScope,
    context: FinancialContext,
    defaults: Parameters<CategoryRepository['insertDefaults']>[2],
  ): Promise<number> {
    assertContext(scope, context);
    if (defaults.length === 0) return 0;
    const cols = contextColumns(context);
    const target =
      context.kind === 'personal'
        ? {
            target: [categories.ownerId, categories.systemKey],
            where: sql`owner_id is not null and system_key is not null`,
          }
        : {
            target: [categories.householdId, categories.systemKey],
            where: sql`household_id is not null and system_key is not null`,
          };
    const inserted = await this.tx
      .insert(categories)
      .values(
        defaults.map((d) => ({
          id: this.ids.next(),
          ...cols,
          kind: d.kind,
          systemKey: d.systemKey,
          name: d.name,
          aliases: [...d.aliases],
          colorIndex: d.colorIndex,
        })),
      )
      .onConflictDoNothing({ target: target.target, where: target.where })
      .returning({ id: categories.id });
    return inserted.length;
  }

  async listByContext(scope: AccessScope, context: FinancialContext): Promise<Category[]> {
    const rows = await this.tx
      .select()
      .from(categories)
      .where(contextWhere(scope, context, categories))
      .orderBy(asc(categories.name));
    return rows.map(toCategory);
  }

  async listForScope(scope: AccessScope): Promise<Category[]> {
    const rows = await this.tx
      .select()
      .from(categories)
      .where(scopeWhere(scope, categories))
      .orderBy(asc(categories.name));
    return rows.map(toCategory);
  }

  async findById(scope: AccessScope, id: string): Promise<Category | null> {
    const [row] = await this.tx
      .select()
      .from(categories)
      .where(and(eq(categories.id, id), scopeWhere(scope, categories)));
    return row ? toCategory(row) : null;
  }

  insert(scope: AccessScope, category: Category): Promise<void> {
    assertContext(scope, category.context);
    const p = category.props;
    return mapConstraintErrors(
      async () => {
        await this.tx.insert(categories).values({
          id: p.id,
          ...contextColumns(p.context),
          kind: p.kind,
          systemKey: p.systemKey,
          name: p.name,
          aliases: [...p.aliases],
          colorIndex: p.colorIndex,
          customColor: p.customColor,
          archivedAt: p.archivedAt,
        });
      },
      {
        categories_owner_name_uq: duplicateCategoryName,
        categories_household_name_uq: duplicateCategoryName,
      },
    );
  }

  save(scope: AccessScope, category: Category): Promise<void> {
    const p = category.props;
    return mapConstraintErrors(
      async () => {
        await this.tx
          .update(categories)
          .set({
            name: p.name,
            aliases: [...p.aliases],
            colorIndex: p.colorIndex,
            customColor: p.customColor,
            archivedAt: p.archivedAt,
            updatedAt: new Date(),
          })
          .where(and(eq(categories.id, p.id), contextWhere(scope, p.context, categories)));
      },
      {
        categories_owner_name_uq: duplicateCategoryName,
        categories_household_name_uq: duplicateCategoryName,
      },
    );
  }

  async delete(scope: AccessScope, id: string): Promise<boolean> {
    const rows = await this.tx
      .delete(categories)
      .where(and(eq(categories.id, id), scopeWhere(scope, categories)))
      .returning({ id: categories.id });
    return rows.length > 0;
  }

  async hasTransactions(scope: AccessScope, id: string): Promise<boolean> {
    const [row] = await this.tx
      .select({ one: sql<number>`1` })
      .from(transactions)
      .where(and(eq(transactions.categoryId, id), scopeWhere(scope)))
      .limit(1);
    return row !== undefined;
  }

  async hasRecurring(scope: AccessScope, id: string): Promise<boolean> {
    const [row] = await this.tx
      .select({ one: sql<number>`1` })
      .from(recurringExpenses)
      .where(and(eq(recurringExpenses.categoryId, id), scopeWhere(scope, recurringExpenses)))
      .limit(1);
    return row !== undefined;
  }
}

export class DrizzleInviteRepository implements InviteRepository {
  constructor(private readonly tx: DbTransaction) {}

  async insert(scope: AccessScope, invite: Invite): Promise<void> {
    const p = invite.props;
    if (p.invitedByUserId !== scope.userId || !scope.householdIds.includes(p.householdId)) {
      throw new Error('Convite fora do scope');
    }
    await this.tx.insert(householdInvites).values({
      id: p.id,
      householdId: p.householdId,
      invitedByUserId: p.invitedByUserId,
      email: p.email,
      tokenHash: p.tokenHash,
      createdAt: p.createdAt,
      expiresAt: p.expiresAt,
    });
  }
}

export class DrizzleLayoutRepository implements DashboardLayoutRepository {
  constructor(
    private readonly tx: DbTransaction,
    private readonly ids: IdGenerator,
  ) {}

  private where(scope: AccessScope, context: FinancialContext) {
    assertContext(scope, context);
    return and(
      eq(dashboardLayouts.userId, scope.userId),
      context.kind === 'personal'
        ? and(eq(dashboardLayouts.context, 'personal'), isNull(dashboardLayouts.householdId))
        : and(
            eq(dashboardLayouts.context, 'household'),
            eq(dashboardLayouts.householdId, context.householdId),
          ),
    );
  }

  async find(scope: AccessScope, context: FinancialContext): Promise<StoredLayout | null> {
    const [row] = await this.tx
      .select({ layout: dashboardLayouts.layout, updatedAt: dashboardLayouts.updatedAt })
      .from(dashboardLayouts)
      .where(this.where(scope, context));
    return row ?? null;
  }

  async save(
    scope: AccessScope,
    context: FinancialContext,
    layout: Record<string, unknown>,
    now: Date,
  ): Promise<StoredLayout> {
    assertContext(scope, context);
    const [row] = await this.tx
      .insert(dashboardLayouts)
      .values({
        id: this.ids.next(),
        userId: scope.userId,
        context: context.kind,
        householdId: context.kind === 'household' ? context.householdId : null,
        layout,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [dashboardLayouts.userId, dashboardLayouts.context, dashboardLayouts.householdId],
        set: { layout, updatedAt: now },
      })
      .returning({ layout: dashboardLayouts.layout, updatedAt: dashboardLayouts.updatedAt });
    if (!row) throw new Error('Falha ao salvar layout');
    return row;
  }
}

type TokenRow = typeof personalAccessTokens.$inferSelect;

export function toPersonalToken(r: TokenRow): PersonalToken {
  return PersonalToken.restore({
    id: r.id,
    userId: r.userId,
    name: r.name,
    prefix: r.tokenPrefix,
    tokenHash: r.tokenHash,
    scopes: r.scopes.filter((s): s is TokenScope => s === 'read' || s === 'write'),
    createdAt: r.createdAt,
    lastUsedAt: r.lastUsedAt,
    expiresAt: r.expiresAt,
    revokedAt: r.revokedAt,
  });
}

export class DrizzleTokenRepository implements PersonalTokenRepository {
  constructor(private readonly tx: DbTransaction) {}

  async insert(scope: AccessScope, token: PersonalToken): Promise<void> {
    const p = token.props;
    if (p.userId !== scope.userId) throw new Error('Token fora do scope');
    await this.tx.insert(personalAccessTokens).values({
      id: p.id,
      userId: p.userId,
      name: p.name,
      tokenPrefix: p.prefix,
      tokenHash: p.tokenHash,
      scopes: [...p.scopes],
      createdAt: p.createdAt,
      expiresAt: p.expiresAt,
    });
  }

  async listForUser(scope: AccessScope): Promise<PersonalToken[]> {
    const rows = await this.tx
      .select()
      .from(personalAccessTokens)
      .where(eq(personalAccessTokens.userId, scope.userId))
      .orderBy(asc(personalAccessTokens.createdAt));
    return rows.map(toPersonalToken);
  }

  async revoke(scope: AccessScope, id: string, now: Date): Promise<boolean> {
    const rows = await this.tx
      .update(personalAccessTokens)
      .set({ revokedAt: sql`coalesce(${personalAccessTokens.revokedAt}, ${now})` })
      .where(and(eq(personalAccessTokens.id, id), eq(personalAccessTokens.userId, scope.userId)))
      .returning({ id: personalAccessTokens.id });
    return rows.length > 0;
  }
}
