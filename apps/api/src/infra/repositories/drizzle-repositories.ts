import { and, asc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import type { AccessScope } from '../../application/access-scope.js';
import type {
  InviteFlowRepositories,
  PersonalTokenLookup,
  ScopedRepositories,
  UnitOfWork,
} from '../../application/ports/repositories.js';
import type { IdGenerator } from '../../application/ports/system.js';
import { ConflictError } from '../../domain/errors.js';
import { Household } from '../../domain/household.js';
import { Invite } from '../../domain/invite.js';
import type { PersonalToken } from '../../domain/personal-token.js';
import type { Database, DbTransaction } from '../db/client.js';
import {
  householdInvites,
  householdMembers,
  households,
  personalAccessTokens,
  users,
} from '../db/schema/index.js';
import { withInviteScope, withScope, withTokenScope } from '../db/scope.js';
import { DrizzleAvatarRepository } from './avatar-repository.js';
import { DrizzleStartingBalanceRepository } from './starting-balance-repository.js';
import {
  DrizzleCategoryRepository,
  DrizzleHouseholdRepository,
  DrizzleInviteRepository,
  DrizzleLayoutRepository,
  DrizzleTokenRepository,
  DrizzleUserRepository,
  alreadyInHousehold,
  toPersonalToken,
} from './core-repositories.js';
import { DrizzleDashboardQueries } from './dashboard-queries.js';
import {
  DrizzleAccountRepository,
  DrizzleBudgetRepository,
  DrizzleSettlementRepository,
  DrizzleTransactionRepository,
} from './finance-repositories.js';
import { DrizzleRecurringExpenseRepository } from './recurring-repositories.js';
import { mapConstraintErrors } from './mappers.js';

export function createScopedRepositories(tx: DbTransaction, ids: IdGenerator): ScopedRepositories {
  return {
    users: new DrizzleUserRepository(tx),
    households: new DrizzleHouseholdRepository(tx),
    categories: new DrizzleCategoryRepository(tx, ids),
    transactions: new DrizzleTransactionRepository(tx),
    recurring: new DrizzleRecurringExpenseRepository(tx),
    budgets: new DrizzleBudgetRepository(tx),
    startingBalance: new DrizzleStartingBalanceRepository(tx, ids),
    avatars: new DrizzleAvatarRepository(tx),
    settlements: new DrizzleSettlementRepository(tx),
    invites: new DrizzleInviteRepository(tx),
    layouts: new DrizzleLayoutRepository(tx, ids),
    tokens: new DrizzleTokenRepository(tx),
    account: new DrizzleAccountRepository(tx),
    queries: new DrizzleDashboardQueries(tx),
  };
}

const householdFull = (): Error => new ConflictError('Este casal já tem dois membros');
const householdClosed = (): Error => new ConflictError('Este casal foi encerrado');

/** Repositórios do fluxo de convite (só o convite do hash e o casal dele são visíveis). */
class DrizzleInviteFlow implements InviteFlowRepositories {
  constructor(
    private readonly tx: DbTransaction,
    private readonly tokenHash: string,
  ) {}

  async findInvite(): Promise<Invite | null> {
    const [row] = await this.tx
      .select()
      .from(householdInvites)
      .where(eq(householdInvites.tokenHash, this.tokenHash));
    return row ? Invite.restore(row) : null;
  }

  async findUserEmail(userId: string): Promise<string | null> {
    const [row] = await this.tx
      .select({ email: users.email })
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)));
    return row?.email ?? null;
  }

  async previewNames(invite: Invite) {
    const [row] = await this.tx
      .select({ householdName: households.name, invitedByName: users.displayName })
      .from(households)
      .innerJoin(users, eq(users.id, invite.props.invitedByUserId))
      .where(and(eq(households.id, invite.householdId), isNull(households.archivedAt)));
    return row ?? null;
  }

  async findHousehold(householdId: string): Promise<Household | null> {
    const rows = await this.tx
      .select({
        name: households.name,
        createdAt: households.createdAt,
        archivedAt: households.archivedAt,
        userId: householdMembers.userId,
        role: householdMembers.role,
        joinedAt: householdMembers.joinedAt,
        leftAt: householdMembers.leftAt,
        rejoinedAt: householdMembers.rejoinedAt,
      })
      .from(households)
      .innerJoin(householdMembers, eq(householdMembers.householdId, households.id))
      .where(eq(households.id, householdId));
    const first = rows[0];
    if (!first) return null;
    return Household.restore({
      id: householdId,
      name: first.name,
      createdAt: first.createdAt,
      archivedAt: first.archivedAt,
      members: rows.map((r) => ({
        userId: r.userId,
        role: r.role,
        joinedAt: r.joinedAt,
        leftAt: r.leftAt,
        rejoinedAt: r.rejoinedAt,
      })),
    });
  }

  async markAccepted(invite: Invite): Promise<boolean> {
    const p = invite.props;
    const rows = await this.tx
      .update(householdInvites)
      .set({ acceptedAt: p.acceptedAt, acceptedByUserId: p.acceptedByUserId })
      .where(
        and(
          eq(householdInvites.id, p.id),
          eq(householdInvites.tokenHash, this.tokenHash),
          isNull(householdInvites.acceptedAt),
          isNull(householdInvites.revokedAt),
        ),
      )
      .returning({ id: householdInvites.id });
    return rows.length > 0;
  }

  join(householdId: string, userId: string): Promise<void> {
    // `joined_at` = now() do banco (mesmo relógio de `left_at`/`created_at`).
    return mapConstraintErrors(
      async () => {
        await this.tx.insert(householdMembers).values({ householdId, userId, role: 'member' });
      },
      {
        household_members_max_active_chk: householdFull,
        household_members_household_active_chk: householdClosed,
        household_members_pkey: () => new ConflictError('Você já participou deste casal'),
        household_members_one_active_uq: alreadyInHousehold,
      },
    );
  }

  rejoin(householdId: string, userId: string): Promise<void> {
    if (!userId) throw new Error('rejoin sem usuário');
    // Reativa a participação (função SECURITY DEFINER restrita ao usuário da transação).
    return mapConstraintErrors(
      async () => {
        await this.tx.execute(sql`select app.rejoin_household(${householdId}::uuid)`);
      },
      {
        household_members_max_active_chk: householdFull,
        household_members_household_active_chk: householdClosed,
        household_members_one_active_uq: alreadyInHousehold,
      },
    );
  }
}

/** Cada `run` = uma transação com `app.user_id` (RLS) + repositórios ligados a ela. */
export class DrizzleUnitOfWork implements UnitOfWork {
  constructor(
    private readonly db: Database,
    private readonly ids: IdGenerator,
  ) {}

  run<T>(scope: AccessScope, work: (repos: ScopedRepositories) => Promise<T>): Promise<T> {
    return withScope(this.db, scope.userId, (tx) => work(createScopedRepositories(tx, this.ids)));
  }

  runInvite<T>(
    input: { tokenHash: string; userId?: string },
    work: (repos: InviteFlowRepositories) => Promise<T>,
  ): Promise<T> {
    return withInviteScope(this.db, input, (tx) =>
      work(new DrizzleInviteFlow(tx, input.tokenHash)),
    );
  }
}

/** Busca de token pessoal pelo prefixo (`withTokenScope`: RLS só expõe esse prefixo). */
export class DrizzleTokenLookup implements PersonalTokenLookup {
  constructor(private readonly db: Database) {}

  findByPrefix(prefix: string): Promise<PersonalToken | null> {
    return withTokenScope(this.db, prefix, async (tx) => {
      const [row] = await tx
        .select()
        .from(personalAccessTokens)
        .where(eq(personalAccessTokens.tokenPrefix, prefix));
      return row ? toPersonalToken(row) : null;
    });
  }

  async touch(token: PersonalToken, now: Date): Promise<void> {
    await withTokenScope(this.db, token.props.prefix, (tx) =>
      tx
        .update(personalAccessTokens)
        .set({ lastUsedAt: now })
        .where(
          and(
            eq(personalAccessTokens.id, token.props.id),
            or(
              isNull(personalAccessTokens.lastUsedAt),
              lt(personalAccessTokens.lastUsedAt, sql`${now}::timestamptz - interval '1 minute'`),
            ),
          ),
        ),
    );
  }
}

/** Resolve o `AccessScope` de um usuário autenticado (casais **ativos** de que é membro). */
export async function resolveAccessScope(db: Database, userId: string): Promise<AccessScope> {
  const rows = await withScope(db, userId, (tx) =>
    tx
      .select({ householdId: householdMembers.householdId })
      .from(householdMembers)
      .innerJoin(households, eq(households.id, householdMembers.householdId))
      .where(
        and(
          eq(householdMembers.userId, userId),
          isNull(householdMembers.leftAt),
          isNull(households.archivedAt),
        ),
      )
      .orderBy(asc(householdMembers.joinedAt)),
  );
  return { userId, householdIds: rows.map((r) => r.householdId) };
}
