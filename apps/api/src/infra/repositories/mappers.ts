import { sql, type SQL } from 'drizzle-orm';
import type { AccessScope } from '../../application/access-scope.js';
import { Category } from '../../domain/category.js';
import { CivilDate } from '../../domain/civil-date.js';
import type { FinancialContext } from '../../domain/context.js';
import { ConflictError } from '../../domain/errors.js';
import { Money } from '../../domain/money.js';
import { Transaction } from '../../domain/transaction.js';
import {
  transactions,
  type budgets,
  type categories,
  type recurringExpenses,
} from '../db/schema/index.js';

type ContextTable =
  typeof transactions | typeof categories | typeof budgets | typeof recurringExpenses;

export type CategoryRow = typeof categories.$inferSelect;
export type TransactionRow = typeof transactions.$inferSelect;

export function contextColumns(context: FinancialContext): {
  ownerId: string | null;
  householdId: string | null;
} {
  return context.kind === 'personal'
    ? { ownerId: context.ownerId, householdId: null }
    : { ownerId: null, householdId: context.householdId };
}

export function rowContext(row: {
  ownerId: string | null;
  householdId: string | null;
}): FinancialContext {
  if (row.ownerId) return { kind: 'personal', ownerId: row.ownerId };
  if (row.householdId) return { kind: 'household', householdId: row.householdId };
  throw new Error('Linha sem contexto (viola owner XOR household)');
}

export function toCategory(r: CategoryRow): Category {
  return Category.restore({
    id: r.id,
    context: rowContext(r),
    kind: r.kind,
    systemKey: r.systemKey,
    name: r.name,
    aliases: r.aliases,
    colorIndex: r.colorIndex,
    customColor: r.customColor,
    archivedAt: r.archivedAt,
  });
}

export function toTransaction(r: TransactionRow): Transaction {
  return Transaction.restore({
    id: r.id,
    context: rowContext(r),
    type: r.type,
    amount: Money.ofCents(r.amountCents),
    occurredOn: CivilDate.parse(r.occurredOn),
    description: r.description,
    paymentMethod: r.paymentMethod,
    bank: r.bank,
    categoryId: r.categoryId,
    paidByUserId: r.paidByUserId,
    createdByUserId: r.createdByUserId,
    installment:
      r.installmentGroupId && r.installmentNumber && r.installmentTotal
        ? { groupId: r.installmentGroupId, number: r.installmentNumber, total: r.installmentTotal }
        : null,
    recurrence:
      r.recurringId && r.recurringMonth
        ? { recurringId: r.recurringId, month: CivilDate.parse(r.recurringMonth).yearMonth }
        : null,
  });
}

/** 1ª camada de isolamento (a 2ª é o RLS): contexto precisa estar no scope. */
export function assertContext(scope: AccessScope, context: FinancialContext): void {
  const ok =
    context.kind === 'personal'
      ? context.ownerId === scope.userId
      : scope.householdIds.includes(context.householdId);
  if (!ok) throw new Error('Contexto fora do scope');
}

/** Filtro SQL de contexto para tabelas com `owner_id`/`household_id`. */
export function contextWhere(
  scope: AccessScope,
  context: FinancialContext,
  t: ContextTable = transactions,
): SQL {
  assertContext(scope, context);
  return context.kind === 'personal'
    ? sql`${t.ownerId} = ${context.ownerId}`
    : sql`${t.householdId} = ${context.householdId}`;
}

/** Tudo que o scope vê: pessoal do usuário + casais ativos dele. */
export function scopeWhere(scope: AccessScope, t: ContextTable = transactions): SQL {
  if (scope.householdIds.length === 0) return sql`${t.ownerId} = ${scope.userId}`;
  return sql`(${t.ownerId} = ${scope.userId} or ${t.householdId} in (${sql.join(
    scope.householdIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  )}))`;
}

interface PgErrorLike {
  code?: string;
  constraint?: string;
}

/** Erro do Postgres (o Drizzle embrulha em `cause`). */
export function pgError(err: unknown): PgErrorLike | null {
  let current: unknown = err;
  for (let i = 0; i < 3 && current; i++) {
    if (typeof current === 'object' && 'code' in current && typeof current.code === 'string') {
      return current as PgErrorLike;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}

/** Converte violações conhecidas em erros de domínio; o resto segue como 500. */
export async function mapConstraintErrors<T>(
  work: () => Promise<T>,
  map: Record<string, () => Error>,
): Promise<T> {
  try {
    return await work();
  } catch (err) {
    const pg = pgError(err);
    const mapped = pg?.constraint ? map[pg.constraint] : undefined;
    if (mapped) throw mapped();
    throw err;
  }
}

export const duplicateCategoryName = (): Error =>
  new ConflictError(
    'Já existe uma categoria ativa com esse nome',
    undefined,
    'category_name_taken',
  );

/** `%`/`_`/`\` literais em LIKE (escape padrão do Postgres é `\`). */
export const likeEscape = (term: string): string => term.replace(/[\\%_]/g, (c) => `\\${c}`);
