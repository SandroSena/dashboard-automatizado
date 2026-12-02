import { and, asc, desc, eq, isNotNull, isNull, lte, sql, type SQL } from 'drizzle-orm';
import type { AccessScope } from '../../application/access-scope.js';
import type {
  ActiveUserDirectory,
  RecurringExpenseRepository,
  RecurringFilter,
} from '../../application/ports/repositories.js';
import { CivilDate } from '../../domain/civil-date.js';
import { Money } from '../../domain/money.js';
import { RecurringExpense } from '../../domain/recurring-expense.js';
import type { Database, DbTransaction } from '../db/client.js';
import { recurringExpenses, users } from '../db/schema/index.js';
import { assertContext, contextColumns, contextWhere, rowContext, scopeWhere } from './mappers.js';

type RecurringRow = typeof recurringExpenses.$inferSelect;

const r = recurringExpenses;

export function toRecurringExpense(row: RecurringRow): RecurringExpense {
  return RecurringExpense.restore({
    id: row.id,
    context: rowContext(row),
    type: row.type,
    description: row.description,
    amount: Money.ofCents(row.amountCents),
    categoryId: row.categoryId,
    paymentMethod: row.paymentMethod,
    bank: row.bank,
    dayOfMonth: row.dayOfMonth,
    startsOn: CivilDate.parse(row.startsOn),
    createdOn: CivilDate.parse(row.createdOn),
    nextChargeOn: CivilDate.parse(row.nextChargeOn),
    lastChargedOn: row.lastChargedOn ? CivilDate.parse(row.lastChargedOn) : null,
    generatedCount: row.generatedCount,
    createdByUserId: row.createdByUserId,
    canceledAt: row.canceledAt,
    createdAt: row.createdAt,
  });
}

/** Colunas alteráveis (contexto, tipo, criador e criação nunca mudam). */
function mutableColumns(x: RecurringExpense) {
  const p = x.props;
  return {
    description: p.description,
    amountCents: p.amount.cents,
    categoryId: p.categoryId,
    paymentMethod: p.paymentMethod,
    bank: p.bank,
    dayOfMonth: p.dayOfMonth,
    startsOn: p.startsOn.toString(),
    nextChargeOn: p.nextChargeOn.toString(),
    lastChargedOn: p.lastChargedOn?.toString() ?? null,
    generatedCount: p.generatedCount,
    canceledAt: p.canceledAt,
  };
}

/** Gastos recorrentes (ADR 0027): sempre filtrados pelo scope, além do RLS (enable + force). */
export class DrizzleRecurringExpenseRepository implements RecurringExpenseRepository {
  constructor(private readonly tx: DbTransaction) {}

  async insert(scope: AccessScope, x: RecurringExpense): Promise<void> {
    const p = x.props;
    assertContext(scope, p.context);
    await this.tx.insert(r).values({
      id: p.id,
      ...contextColumns(p.context),
      type: p.type,
      ...mutableColumns(x),
      createdOn: p.createdOn.toString(),
      createdByUserId: p.createdByUserId,
      createdAt: p.createdAt,
      updatedAt: p.createdAt,
    });
  }

  async findById(scope: AccessScope, id: string): Promise<RecurringExpense | null> {
    const [row] = await this.tx
      .select()
      .from(r)
      .where(and(eq(r.id, id), scopeWhere(scope, r)));
    return row ? toRecurringExpense(row) : null;
  }

  async lockById(scope: AccessScope, id: string): Promise<RecurringExpense | null> {
    const [row] = await this.tx
      .select()
      .from(r)
      .where(and(eq(r.id, id), scopeWhere(scope, r)))
      .for('update');
    return row ? toRecurringExpense(row) : null;
  }

  async list(scope: AccessScope, filter: RecurringFilter): Promise<RecurringExpense[]> {
    const where: SQL[] = [
      filter.context ? contextWhere(scope, filter.context, r) : scopeWhere(scope, r),
    ];
    if (filter.status === 'active') where.push(isNull(r.canceledAt));
    if (filter.status === 'canceled') where.push(isNotNull(r.canceledAt));
    const rows = await this.tx
      .select()
      .from(r)
      .where(and(...where))
      .orderBy(
        sql`(${r.canceledAt} is not null)`,
        asc(r.nextChargeOn),
        desc(r.canceledAt),
        asc(r.id),
      );
    return rows.map(toRecurringExpense);
  }

  async save(scope: AccessScope, x: RecurringExpense): Promise<void> {
    await this.tx
      .update(r)
      .set({ ...mutableColumns(x), updatedAt: new Date() })
      .where(and(eq(r.id, x.id), contextWhere(scope, x.context, r)));
  }

  async listDueIds(scope: AccessScope, today: CivilDate): Promise<string[]> {
    // Índice parcial recurring_expenses_due_idx (created_by_user_id, next_charge_on).
    const rows = await this.tx
      .select({ id: r.id })
      .from(r)
      .where(
        and(
          eq(r.createdByUserId, scope.userId),
          isNull(r.canceledAt),
          lte(r.nextChargeOn, today.toString()),
          scopeWhere(scope, r),
        ),
      )
      .orderBy(asc(r.nextChargeOn), asc(r.id));
    return rows.map((row) => row.id);
  }

  async cancelAllOfHousehold(scope: AccessScope, householdId: string, now: Date): Promise<number> {
    const rows = await this.tx
      .update(r)
      .set({ canceledAt: now, updatedAt: now })
      .where(and(contextWhere(scope, { kind: 'household', householdId }, r), isNull(r.canceledAt)))
      .returning({ id: r.id });
    return rows.length;
  }
}

/**
 * Ids dos usuários não excluídos (a tabela `users` não tem RLS — a API já a lê na autenticação).
 * Só ids: nenhum dado pessoal sai daqui; a geração roda depois no scope de cada um.
 */
export class DrizzleActiveUserDirectory implements ActiveUserDirectory {
  constructor(private readonly db: Database) {}

  async listActiveUserIds(): Promise<string[]> {
    const rows = await this.db
      .select({ id: users.id })
      .from(users)
      .where(isNull(users.deletedAt))
      .orderBy(asc(users.id));
    return rows.map((row) => row.id);
  }
}
