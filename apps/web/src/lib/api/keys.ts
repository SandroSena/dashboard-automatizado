import type { QueryClient } from '@tanstack/react-query';

/**
 * Prefixos das query keys (skill react-patterns: chaves hierárquicas com o contexto). Cada
 * feature monta o resto da chave; estes prefixos servem para invalidar em grupo.
 */
export const queryRoots = {
  transactions: ['transactions'] as const,
  dashboard: ['dashboard'] as const,
  budgets: ['budgets'] as const,
  categories: ['categories'] as const,
  household: ['household'] as const,
  recurring: ['recurring'] as const,
  search: ['search'] as const,
  tokens: ['tokens'] as const,
};

/**
 * Depois de criar/editar/excluir lançamentos: resumos, orçamentos x realizado, saldo do casal,
 * Status financeiro (sob `dashboard`) e busca mudam no servidor (regra de negócio fica lá) — o
 * front só busca de novo.
 */
export async function invalidateAfterTransactionChange(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryRoots.transactions }),
    queryClient.invalidateQueries({ queryKey: queryRoots.dashboard }),
    queryClient.invalidateQueries({ queryKey: queryRoots.household }),
    queryClient.invalidateQueries({ queryKey: queryRoots.search }),
  ]);
}
