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
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { AccessScope } from '../../application/access-scope.js';
import type {
  AccountRepository,
  BudgetRepository,
  InstallmentPurchaseFilter,
  InstallmentPurchaseKey,
  SearchHit,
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
  recurringExpenses,
  sessions,
  settlements,
  startingBalances,
  transactions,
  userAvatars,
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
    bank: p.bank,
    categoryId: p.categoryId,
    paidByUserId: p.paidByUserId,
    createdByUserId: p.createdByUserId,
    installmentGroupId: p.installment?.groupId ?? null,
    installmentNumber: p.installment?.number ?? null,
    installmentTotal: p.installment?.total ?? null,
  };
}

/** Insert: inclui o vínculo com o recorrente (imutável: o `update` nunca o reescreve). */
const transactionValues = (t: Transaction) => ({
  id: t.id,
  ...transactionColumns(t),
  recurringId: t.props.recurrence?.recurringId ?? null,
  recurringMonth: t.props.recurrence?.month.firstDay.toString() ?? null,
});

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
  if (filter.bank) {
    where.push(
      // `none` = só pessoais sem banco (os antigos); o casal nunca casa com o filtro de banco.
      filter.bank === 'none'
        ? sql`${transactions.bank} is null and ${transactions.ownerId} is not null`
        : eq(transactions.bank, filter.bank),
    );
  }
  if (filter.paidByUserId) where.push(eq(transactions.paidByUserId, filter.paidByUserId));
  if (filter.search) {
    where.push(ilike(transactions.description, `%${likeEscape(filter.search)}%`));
  }
  if (filter.installmentsOnly) where.push(isNotNull(transactions.installmentGroupId));
  // Usa o UNIQUE (recurring_id, recurring_month) como índice.
  if (filter.recurringId) where.push(eq(transactions.recurringId, filter.recurringId));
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

  async insertGenerated(scope: AccessScope, list: readonly Transaction[]): Promise<string[]> {
    if (list.length === 0) return [];
    for (const t of list) {
      assertContext(scope, t.context);
      if (!t.props.recurrence) throw new Error('insertGenerated: lançamento sem recorrente');
    }
    return await mapConstraintErrors(
      async () => {
        const rows = await this.tx
          .insert(transactions)
          .values(list.map(transactionValues))
          .onConflictDoNothing({ target: [transactions.recurringId, transactions.recurringMonth] })
          .returning({ id: transactions.id });
        return rows.map((r) => r.id);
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

  async listByInstallmentGroups(
    scope: AccessScope,
    groupIds: readonly string[],
  ): Promise<Transaction[]> {
    if (groupIds.length === 0) return [];
    const rows = await this.tx
      .select()
      .from(transactions)
      .where(and(inArray(transactions.installmentGroupId, [...groupIds]), scopeWhere(scope)))
      .orderBy(asc(transactions.installmentGroupId), asc(transactions.installmentNumber));
    return rows.map(toTransaction);
  }

  async listInstallmentPurchaseKeys(
    scope: AccessScope,
    filter: InstallmentPurchaseFilter & {
      readonly limit: number;
      readonly cursor?: InstallmentPurchaseKey;
    },
  ): Promise<InstallmentPurchaseKey[]> {
    const q = purchaseGroupParts(scope, filter);
    const p = this.tx
      .select({
        groupId: sql<string>`${transactions.installmentGroupId}`.as('group_id'),
        sortDate: sql<string>`${q.sortDate}`.as('sort_date'),
      })
      .from(transactions)
      .where(q.where)
      .groupBy(transactions.installmentGroupId)
      .having(q.having)
      .as('p');
    const c = filter.cursor;
    const rows = await this.tx
      .select({ groupId: p.groupId, sortDate: sql<string>`${p.sortDate}::text` })
      .from(p)
      .where(
        c
          ? sql`(${p.sortDate}, ${p.groupId}) < (${c.sortDate.toString()}::date, ${c.groupId}::uuid)`
          : undefined,
      )
      .orderBy(sql`${p.sortDate} desc`, sql`${p.groupId} desc`)
      .limit(filter.limit);
    return rows.map((r) => ({ groupId: r.groupId, sortDate: CivilDate.parse(r.sortDate) }));
  }

  async installmentPurchaseTotals(
    scope: AccessScope,
    filter: InstallmentPurchaseFilter,
    today: CivilDate,
  ): Promise<{ count: number; remainingExpenseCents: number }> {
    const q = purchaseGroupParts(scope, filter);
    const t = transactions;
    const p = this.tx
      .select({
        refType: sql<string>`${refOf(t.type)}`.as('ref_type'),
        remaining:
          sql<string>`coalesce(sum(${t.amountCents}) filter (where ${t.occurredOn} > ${today.toString()}::date), 0)`.as(
            'remaining',
          ),
      })
      .from(t)
      .where(q.where)
      .groupBy(t.installmentGroupId)
      .having(q.having)
      .as('p');
    const [row] = await this.tx
      .select({
        count: sql<number>`count(*)::int`,
        remaining: sql<string>`coalesce(sum(${p.remaining}) filter (where ${p.refType} = 'expense'), 0)`,
      })
      .from(p);
    return { count: row?.count ?? 0, remainingExpenseCents: Number(row?.remaining ?? 0) };
  }

  async searchGrouped(
    scope: AccessScope,
    input: { context: FinancialContext; search: string; today: CivilDate; limit: number },
  ): Promise<SearchHit[]> {
    const t = transactions;
    const today = input.today.toString();
    // Representante: a parcela encontrada mais recente até hoje; se todas futuras, a próxima.
    const h = this.tx
      .select({
        repId: sql<string>`coalesce(
          (array_agg(${t.id} order by ${t.occurredOn} desc, ${t.id} desc)
            filter (where ${t.occurredOn} <= ${today}::date))[1],
          (array_agg(${t.id} order by ${t.occurredOn}, ${t.id}))[1])`.as('rep_id'),
        repDate: sql<string>`coalesce(
          max(${t.occurredOn}) filter (where ${t.occurredOn} <= ${today}::date),
          min(${t.occurredOn}))`.as('rep_date'),
        matched: sql<number>`count(*)::int`.as('matched'),
      })
      .from(t)
      .where(and(...searchGroupedWhere(scope, input)))
      .groupBy(sql`coalesce(${t.installmentGroupId}, ${t.id})`)
      .as('h');
    const rows = await this.tx
      .select({ row: transactions, matched: h.matched })
      .from(transactions)
      .innerJoin(h, eq(transactions.id, h.repId))
      .where(scopeWhere(scope))
      .orderBy(sql`${h.repDate} desc`, desc(transactions.id))
      .limit(input.limit);
    return rows.map((r) => ({ transaction: toTransaction(r.row), matchedCount: r.matched }));
  }

  async countSearchGrouped(
    scope: AccessScope,
    input: { context: FinancialContext; search: string },
  ): Promise<number> {
    const t = transactions;
    const [row] = await this.tx
      .select({ n: sql<number>`count(distinct coalesce(${t.installmentGroupId}, ${t.id}))::int` })
      .from(t)
      .where(and(...searchGroupedWhere(scope, input)));
    return row?.n ?? 0;
  }
}

/** Valor da parcela de referência (menor número existente) numa agregação por grupo. */
const refOf = (col: SQL | AnyPgColumn): SQL =>
  sql`(array_agg(${col} order by ${transactions.installmentNumber}))[1]`;

/** WHERE/HAVING e data de ordenação das compras agregadas (agrupadas por grupo). */
function purchaseGroupParts(
  scope: AccessScope,
  filter: InstallmentPurchaseFilter,
): { where: SQL | undefined; having: SQL | undefined; sortDate: SQL } {
  const t = transactions;
  const where = and(
    filter.context ? contextWhere(scope, filter.context) : scopeWhere(scope),
    isNotNull(t.installmentGroupId),
  );
  const bounds: SQL[] = [];
  if (filter.from) bounds.push(sql`${t.occurredOn} >= ${filter.from.toString()}::date`);
  if (filter.to) bounds.push(sql`${t.occurredOn} <= ${filter.to.toString()}::date`);
  const inPeriod = bounds.length > 0 ? sql.join(bounds, sql` and `) : null;
  const having: SQL[] = [];
  if (inPeriod) having.push(sql`bool_or(${inPeriod})`);
  if (filter.categoryId) having.push(sql`${refOf(t.categoryId)} = ${filter.categoryId}::uuid`);
  if (filter.type) having.push(sql`${refOf(t.type)} = ${filter.type}`);
  if (filter.paymentMethod) {
    having.push(sql`${refOf(t.paymentMethod)} = ${filter.paymentMethod}`);
  }
  if (filter.bank) {
    having.push(
      filter.bank === 'none'
        ? sql`${refOf(t.bank)} is null and ${refOf(t.ownerId)} is not null`
        : sql`${refOf(t.bank)} = ${filter.bank}`,
    );
  }
  if (filter.search) {
    having.push(sql`${refOf(t.description)} ilike ${`%${likeEscape(filter.search)}%`}`);
  }
  return {
    where,
    having: having.length > 0 ? and(...having) : undefined,
    // Com período: a (última) parcela do período; sem: a parcela de referência (≈ compra).
    sortDate: inPeriod ? sql`max(${t.occurredOn}) filter (where ${inPeriod})` : refOf(t.occurredOn),
  };
}

function searchGroupedWhere(
  scope: AccessScope,
  input: { context: FinancialContext; search: string },
): SQL[] {
  return [
    contextWhere(scope, input.context),
    ilike(transactions.description, `%${likeEscape(input.search)}%`),
  ];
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
    // Ordem respeita as FKs: transações → recorrentes → orçamentos → categorias (o ponto de
    // partida não tem FK para elas; sai junto).
    await this.tx.delete(transactions).where(eq(transactions.ownerId, me));
    await this.tx.delete(recurringExpenses).where(eq(recurringExpenses.ownerId, me));
    await this.tx.delete(budgets).where(eq(budgets.ownerId, me));
    await this.tx.delete(startingBalances).where(eq(startingBalances.ownerId, me));
    // Foto de perfil: o usuário é anonimizado (não apagado), então a FK em cascata não basta.
    await this.tx.delete(userAvatars).where(eq(userAvatars.userId, me));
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
