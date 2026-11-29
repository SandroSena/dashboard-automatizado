import type { Category } from '../../../domain/category.js';
import type { CivilDate } from '../../../domain/civil-date.js';
import { NotFoundError } from '../../../domain/errors.js';
import type { RecurringExpense } from '../../../domain/recurring-expense.js';
import type { Transaction } from '../../../domain/transaction.js';
import type { AccessScope } from '../../access-scope.js';
import type { ScopedRepositories } from '../../ports/repositories.js';
import type { IdGenerator } from '../../ports/system.js';
import type { TransactionView } from '../transactions/transaction-view.js';

/** Recorrente + categoria resolvida (read model para HTTP/MCP). */
export interface RecurringView {
  readonly recurring: RecurringExpense;
  readonly category: Category;
}

/** Resultado de criar/alterar: o recorrente e os lançamentos gerados na hora (se venceram). */
export interface RecurringChangeResult extends RecurringView {
  readonly generated: readonly TransactionView[];
}

export async function withRecurringCategories(
  repos: ScopedRepositories,
  scope: AccessScope,
  list: readonly RecurringExpense[],
): Promise<RecurringView[]> {
  if (list.length === 0) return [];
  const byId = new Map((await repos.categories.listForScope(scope)).map((c) => [c.id, c]));
  return list.map((recurring) => {
    const category = byId.get(recurring.props.categoryId);
    if (!category) throw new NotFoundError('Categoria');
    return { recurring, category };
  });
}

/**
 * Gera as cobranças vencidas até `today` de um recorrente **já travado** (ou recém-criado na
 * mesma transação) e salva o cursor avançado. O lançamento sai registrado (`created_by`) pelo
 * usuário da transação — a política RLS de INSERT exige — e, no casal, pago por quem criou.
 * Idempotente: o cursor avança na mesma transação e o UNIQUE(recurring_id, mês) descarta
 * qualquer repetição.
 */
export async function chargeDue(
  repos: ScopedRepositories,
  scope: AccessScope,
  recurring: RecurringExpense,
  today: CivilDate,
  ids: IdGenerator,
): Promise<{ recurring: RecurringExpense; generated: Transaction[] }> {
  const { dates, next } = recurring.dueCharges(today);
  if (dates.length === 0) return { recurring, generated: [] };
  const charges = dates.map((date) => recurring.chargeTransaction(ids.next(), date, scope.userId));
  const inserted = new Set(await repos.transactions.insertGenerated(scope, charges));
  await repos.recurring.save(scope, next);
  return { recurring: next, generated: charges.filter((t) => inserted.has(t.id)) };
}
