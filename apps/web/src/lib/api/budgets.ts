import {
  budgetSchema,
  budgetVsActualSchema,
  listBudgetsResponseSchema,
  type BudgetDto,
  type BudgetVsActualDto,
  type SetBudgetBody,
} from '@repo/shared';
import { queryOptions } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { contextKey, contextParams, toSearch, type FinanceContext } from '@/lib/finance-context';
import { queryRoots } from './keys';

export const budgetKeys = {
  list: (ctx: FinanceContext, month: string) =>
    [...queryRoots.budgets, contextKey(ctx), month] as const,
  vsActual: (ctx: FinanceContext, month: string) =>
    [...queryRoots.dashboard, 'budget-vs-actual', contextKey(ctx), month] as const,
};

export const budgetsQueryOptions = (ctx: FinanceContext, month: string) =>
  queryOptions({
    queryKey: budgetKeys.list(ctx, month),
    queryFn: ({ signal }): Promise<BudgetDto[]> =>
      apiRequest(`/api/budgets${toSearch({ ...contextParams(ctx), month })}`, {
        schema: listBudgetsResponseSchema,
        signal,
      }).then((r) => r.items),
  });

/** Orçado × realizado (faixas ok/warning/over calculadas pela API). */
export const budgetVsActualQueryOptions = (ctx: FinanceContext, month: string) =>
  queryOptions({
    queryKey: budgetKeys.vsActual(ctx, month),
    queryFn: ({ signal }): Promise<BudgetVsActualDto> =>
      apiRequest(`/api/dashboard/budget-vs-actual${toSearch({ ...contextParams(ctx), month })}`, {
        schema: budgetVsActualSchema,
        signal,
      }),
  });

export function setBudget(body: SetBudgetBody): Promise<BudgetDto> {
  return apiRequest('/api/budgets', { method: 'PUT', body, schema: budgetSchema });
}

export async function deleteBudget(id: string): Promise<void> {
  await apiRequest(`/api/budgets/${id}`, { method: 'DELETE' });
}
