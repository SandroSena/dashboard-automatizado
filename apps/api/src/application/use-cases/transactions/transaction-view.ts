import type { Category } from '../../../domain/category.js';
import type { Transaction } from '../../../domain/transaction.js';
import type { AccessScope } from '../../access-scope.js';
import type { ScopedRepositories } from '../../ports/repositories.js';

/** Lançamento + categoria resolvida (read model para HTTP/MCP). */
export interface TransactionView {
  readonly transaction: Transaction;
  readonly category: Category;
}

/** Anexa as categorias (uma consulta para todos os contextos do scope). */
export async function withCategories(
  repos: ScopedRepositories,
  scope: AccessScope,
  transactions: readonly Transaction[],
): Promise<TransactionView[]> {
  if (transactions.length === 0) return [];
  const byId = new Map((await repos.categories.listForScope(scope)).map((c) => [c.id, c]));
  return transactions.map((transaction) => {
    const category = byId.get(transaction.categoryId);
    if (!category) throw new Error('Categoria do lançamento fora do scope');
    return { transaction, category };
  });
}
