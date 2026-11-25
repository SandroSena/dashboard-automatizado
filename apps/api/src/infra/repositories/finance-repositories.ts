import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  lte,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { AccessScope } from '../../application/access-scope.js';
import type {
  AccountRepository,
  BudgetRepository,
  SettlementRepository,
  TransactionFilter,
  TransactionRepository,
} from '../../application/ports/repositories.js';
import { Budget } from '../../domain/budget.js';
import { CivilDate, type YearMonth } from '../../domain/civil-date.js';
import type { FinancialContext } from '../../domain/context.js';
import { ConflictError, ValidationError } from '../../domain/errors.js';
import { Money } from '../../domain/money.js';
import { Settlement } from '../../domain/settlement.js';
import type { Transaction } from '../../domain/transaction.js';
import type { DbTransaction } from '../db/client.js';
import {
  accounts,
  budgets,
  categories,
  dashboardLayouts,
  oauthAccessTokens,
  oauthClients,
  oauthConsents,
  oauthRefreshTokens,
  personalAccessTokens,
  sessions,
  settlements,
  transactions,
  users,
} from '../db/schema/index.js';
import { DELETED_USER_NAME } from './core-repositories.js';
import {
  assertContext,
  contextColumns,
  contextWhere,
  likeEscape,
  mapConstraintErrors,
  rowContext,
  scopeWhere,
  toTransaction,
} from './mappers.js';

const inactivePayer = (): Error =>
  ValidationError.field('paidByUserId', 'Quem pagou precisa ser membro ativo do casal');

function transactionColumns(t: Transaction) {
  const p = t.props;
  return {
    ...contextColumns(p.context),
    type: p.type,
    amountCents: p.amount.cents,
    occurredOn: p.occurredOn.toString(),
    description: p.description,
    paymentMethod: p.paymentMethod,
    categoryId: p.categoryId,
    paidByUserId: p.paidByUserId,
    createdByUserId: p.createdByUserId,
    installmentGroupId: p.installment?.groupId ?? null,
    installmentNumber: p.installment?.number ?? null,
    installmentTotal: p.installment?.total ?? null,
  };
}

const transactionValues = (t: Transaction) => ({ id: t.id, ...transactionColumns(t) });

/** Condições comuns de listagem/contagem (sempre dentro do scope). */
export function transactionConditions(
  scope: AccessScope,
  filter: Omit<TransactionFilter, 'limit'>,
): SQL[] {
  const where: SQL[] = [filter.context ? contextWhere(scope, filter.context) : scopeWhere(scope)];
  if (filter.from) where.push(gte(transactions.occurredOn, filter.from.toString()));
  if (filter.to) where.push(lte(transactions.occurredOn, filter.to.toString()));
  if (filter.categoryId) where.push(eq(transactions.categoryId, filter.categoryId));
  if (filter.type) where.push(eq(transactions.type, filter.type));
  if (filter.paymentMethod) where.push(eq(transactions.paymentMethod, filter.paymentMethod));
  if (filter.paidByUserId) where.push(eq(transactions.paidByUserId, filter.paidByUserId));
  if (filter.search) {
    where.push(ilike(transactions.description, `%${likeEscape(filter.search)}%`));
  }
  if (filter.cursor) {
    where.push(
      sql`(${transactions.occurredOn}, ${transactions.id}) < (${filter.cursor.occurredOn.toString()}::date, ${filter.cursor.id}::uuid)`,
    );
  }
  return where;
}

export class DrizzleTransactionRepository implements TransactionRepository {
  constructor(private readonly tx: DbTransaction) {}

  async insertMany(scope: AccessScope, list: readonly Transaction[]): Promise<void> {
    if (list.length === 0) return;
    for (const t of list) assertContext(scope, t.context);
    await mapConstraintErrors(
      async () => {
        await this.tx.insert(transactions).values(list.map(transactionValues));
      },
      { transactions_paid_by_active_member_chk: inactivePayer },
    );
  }

  async findById(scope: AccessScope, id: string): Promise<Transaction | null> {
    const [row] = await this.tx
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, id), scopeWhere(scope)));
    return row ? toTransaction(row) : null;
  }

  async update(scope: AccessScope, t: Transaction): Promise<void> {
    const values = transactionColumns(t);
    await mapConstraintErrors(
      async () => {
        await this.tx
          .update(transactions)
          .set({ ...values, updatedAt: new Date() })
          .where(and(eq(transactions.id, t.id), contextWhere(scope, t.context)));
      },
      { transactions_paid_by_active_member_chk: inactivePayer },
    );
  }

  async deleteMany(scope: AccessScope, ids: readonly string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const rows = await this.tx
      .delete(transactions)
      .where(and(inArray(transactions.id, [...ids]), scopeWhere(scope)))
      .returning({ id: transactions.id });
    return rows.map((r) => r.id);
  }

  async listInstallments(
    scope: AccessScope,
    groupId: string,
    fromNumber: number,
  ): Promise<Transaction[]> {
    const rows = await this.tx
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.installmentGroupId, groupId),
          gte(transactions.installmentNumber, fromNumber),
          scopeWhere(scope),
        ),
      )
      .orderBy(asc(transactions.installmentNumber));
    return rows.map(toTransaction);
  }

  async list(scope: AccessScope, filter: TransactionFilter): Promise<Transaction[]> {
    const rows = await this.tx
      .select()
      .from(transactions)
      .where(and(...transactionConditions(scope, filter)))
      .orderBy(desc(transactions.occurredOn), desc(transactions.id))
      .limit(filter.limit);
    return rows.map(toTransaction);
  }

  async count(
    scope: AccessScope,
    filter: Omit<TransactionFilter, 'limit' | 'cursor'>,
  ): Promise<number> {
    const [row] = await this.tx
      .select({ n: sql<number>`count(*)::int` })
      .from(transactions)
      .where(and(...transactionConditions(scope, filter)));
    return row?.n ?? 0;
  }
}

type BudgetRow = typeof budgets.$inferSelect;

function toBudget(r: BudgetRow): Budget {
  return Budget.restore({
    id: r.id,
    context: rowContext(r),
    categoryId: r.categoryId,
    month: CivilDate.parse(r.month).yearMonth,
    amount: Money.ofCents(r.amountCents),
  });
}

export class DrizzleBudgetRepository implements BudgetRepository {
  constructor(private readonly tx: DbTransaction) {}

  async upsert(scope: AccessScope, budget: Budget): Promise<Budget> {
    const p = budget.props;
    assertContext(scope, p.context);
    const cols = contextColumns(p.context);
    const target =
      p.context.kind === 'personal'
        ? {
            target: [budgets.ownerId, budgets.month, budgets.categoryId],
            targetWhere: sql`owner_id is not null`,
          }
        : {
            target: [budgets.householdId, budgets.month, budgets.categoryId],
            targetWhere: sql`household_id is not null`,
          };
    const [row] = await this.tx
      .insert(budgets)
      .values({
        id: p.id,
        ...cols,
        categoryId: p.categoryId,
        month: p.month.firstDay.toString(),
        amountCents: p.amount.cents,
      })
      .onConflictDoUpdate({
        ...target,
        set: { amountCents: p.amount.cents, updatedAt: new Date() },
      })
      .returning();
    if (!row) throw new Error('Falha ao salvar orçamento');
    return toBudget(row);
  }

  async listByMonth(
    scope: AccessScope,
    context: FinancialContext,
    month: YearMonth,
  ): Promise<Budget[]> {
    const rows = await this.tx
      .select()
      .from(budgets)
      .where(
        and(contextWhere(scope, context, budgets), eq(budgets.month, month.firstDay.toString())),
      );
    return rows.map(toBudget);
  }

  async findById(scope: AccessScope, id: string): Promise<Budget | null> {
    const [row] = await this.tx
      .select()
      .from(budgets)
      .where(and(eq(budgets.id, id), scopeWhere(scope, budgets)));
    return row ? toBudget(row) : null;
  }

  async delete(scope: AccessScope, id: string): Promise<boolean> {
    const rows = await this.tx
      .delete(budgets)
      .where(and(eq(budgets.id, id), scopeWhere(scope, budgets)))
      .returning({ id: budgets.id });
    return rows.length > 0;
  }
}

type SettlementRow = typeof settlements.$inferSelect;

function toSettlement(r: SettlementRow): Settlement {
  return Settlement.restore({
    id: r.id,
    householdId: r.householdId,
    fromUserId: r.fromUserId,
    toUserId: r.toUserId,
    amount: Money.ofCents(r.amountCents),
    settledOn: CivilDate.parse(r.settledOn),
    note: r.note,
    createdByUserId: r.createdByUserId,
  });
}

function assertHousehold(scope: AccessScope, householdId: string): void {
  if (!scope.householdIds.includes(householdId)) throw new Error('Casal fora do scope');
}

export class DrizzleSettlementRepository implements SettlementRepository {
  constructor(private readonly tx: DbTransaction) {}

  async insert(scope: AccessScope, s: Settlement): Promise<void> {
    const p = s.props;
    assertHousehold(scope, p.householdId);
    await mapConstraintErrors(
      async () => {
        await this.tx.insert(settlements).values({
          id: p.id,
          householdId: p.householdId,
          fromUserId: p.fromUserId,
          toUserId: p.toUserId,
          amountCents: p.amount.cents,
          settledOn: p.settledOn.toString(),
          note: p.note,
          createdByUserId: p.createdByUserId,
        });
      },
      {
        settlements_active_members_chk: () =>
          ValidationError.field('fromUserId', 'Acerto só entre membros ativos do casal'),
      },
    );
  }

  async listByHousehold(scope: AccessScope, householdId: string): Promise<Settlement[]> {
    assertHousehold(scope, householdId);
    const rows = await this.tx
      .select()
      .from(settlements)
      .where(eq(settlements.householdId, householdId))
      .orderBy(desc(settlements.settledOn), desc(settlements.id));
    return rows.map(toSettlement);
  }

  async findById(scope: AccessScope, householdId: string, id: string) {
    assertHousehold(scope, householdId);
    const [row] = await this.tx
      .select()
      .from(settlements)
      .where(and(eq(settlements.id, id), eq(settlements.householdId, householdId)));
    return row ? toSettlement(row) : null;
  }

  async delete(scope: AccessScope, householdId: string, id: string): Promise<boolean> {
    assertHousehold(scope, householdId);
    const rows = await this.tx
      .delete(settlements)
      .where(and(eq(settlements.id, id), eq(settlements.householdId, householdId)))
      .returning({ id: settlements.id });
    return rows.length > 0;
  }
}

export class DrizzleAccountRepository implements AccountRepository {
  constructor(private readonly tx: DbTransaction) {}

  async deletePersonalDataAndAnonymize(scope: AccessScope, now: Date): Promise<void> {
    if (scope.householdIds.length > 0) {
      throw new ConflictError('Saia dos seus casais antes de excluir a conta.');
    }
    const me = scope.userId;
    // Ordem respeita as FKs: transações → orçamentos → categorias.
    await this.tx.delete(transactions).where(eq(transactions.ownerId, me));
    await this.tx.delete(budgets).where(eq(budgets.ownerId, me));
    await this.tx
      .delete(categories)
      .where(and(isNotNull(categories.ownerId), eq(categories.ownerId, me)));
    await this.tx.delete(dashboardLayouts).where(eq(dashboardLayouts.userId, me));
    await this.tx.delete(personalAccessTokens).where(eq(personalAccessTokens.userId, me));
    // Conexões OAuth (Claude): tokens, consentimentos e clientes que a pessoa tenha criado.
    await this.tx.delete(oauthAccessTokens).where(eq(oauthAccessTokens.userId, me));
    await this.tx.delete(oauthRefreshTokens).where(eq(oauthRefreshTokens.userId, me));
    await this.tx.delete(oauthConsents).where(eq(oauthConsents.userId, me));
    await this.tx.delete(oauthClients).where(eq(oauthClients.userId, me));
    // Convites com o e-mail da pessoa (inclusive de casais que ela já não vê).
    await this.tx.execute(sql`select app.scrub_invites_of_current_user()`);
    await this.tx.delete(sessions).where(eq(sessions.userId, me));
    await this.tx.delete(accounts).where(eq(accounts.userId, me));
    await this.tx
      .update(users)
      .set({
        email: null,
        emailVerified: false,
        image: null,
        displayName: DELETED_USER_NAME,
        dashboardHintDismissedAt: null,
        deletedAt: now,
        updatedAt: now,
      })
      .where(eq(users.id, me));
  }
}
