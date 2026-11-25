import { dashboardLayoutResponseSchema, type DashboardLayout } from '@repo/shared';
import { queryOptions } from '@tanstack/react-query';
import type { z } from 'zod';
import { apiRequest } from '@/lib/api-client';
import {
  contextBody,
  contextKey,
  contextParams,
  toSearch,
  type FinanceContext,
} from '@/lib/finance-context';

export type DashboardLayoutResponse = z.infer<typeof dashboardLayoutResponseSchema>;

/**
 * Layout do painel (por pessoa e por contexto). Raiz própria (fora de `dashboard`) para não
 * ser buscado de novo a cada lançamento — o layout só muda quando a pessoa salva.
 */
export const dashboardLayoutKeys = {
  all: ['dashboard-layout'] as const,
  of: (ctx: FinanceContext) => ['dashboard-layout', contextKey(ctx)] as const,
};

export const dashboardLayoutQueryOptions = (ctx: FinanceContext) =>
  queryOptions({
    queryKey: dashboardLayoutKeys.of(ctx),
    queryFn: ({ signal }): Promise<DashboardLayoutResponse> =>
      apiRequest(`/api/dashboard/layout${toSearch(contextParams(ctx))}`, {
        schema: dashboardLayoutResponseSchema,
        signal,
      }),
    staleTime: 5 * 60 * 1000,
  });

/** `PUT /api/dashboard/layout` — só no "Salvar painel". */
export function saveDashboardLayout(
  ctx: FinanceContext,
  layout: DashboardLayout,
): Promise<DashboardLayoutResponse> {
  return apiRequest('/api/dashboard/layout', {
    method: 'PUT',
    body: { ...contextBody(ctx), layout },
    schema: dashboardLayoutResponseSchema,
  });
}
