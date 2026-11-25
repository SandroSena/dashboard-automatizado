import { monthRangeResponseSchema, type MonthRangeDto } from '@repo/shared';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { toSearch } from '@/lib/finance-context';
import { queryRoots } from './keys';

/** Contexto do seletor de mês (como na lista de lançamentos: `all` = pessoais + casal). */
export type MonthRangeContext =
  { context: 'all' | 'personal' } | { context: 'household'; householdId: string };

/**
 * Até onde vai o seletor de mês (`GET /api/dashboard/month-range`): o servidor diz o último mês
 * com lançamento visível no contexto, já limitado a 24 meses à frente (ADR 0024).
 */
export const monthRangeQueryOptions = (params: MonthRangeContext) =>
  queryOptions({
    queryKey: [...queryRoots.dashboard, 'month-range', params] as const,
    queryFn: ({ signal }): Promise<MonthRangeDto> =>
      apiRequest(`/api/dashboard/month-range${toSearch({ ...params })}`, {
        schema: monthRangeResponseSchema,
        signal,
      }),
    staleTime: 60 * 1000,
  });

/**
 * Último mês que o seletor oferece. Enquanto carrega (ou se falhar), `undefined`: o seletor
 * fica como antes (só o mês corrente e os anteriores) — nada quebra por isso.
 */
export function useMaxSelectableMonth(params: MonthRangeContext): string | undefined {
  const q = useQuery(monthRangeQueryOptions(params));
  return q.data?.maxSelectableMonth;
}

/**
 * Limites das setas ‹ › do seletor (Fase 7): o último é o mesmo do seletor; o primeiro é o
 * primeiro mês com lançamento no contexto (`firstMonth`). Enquanto carrega, `undefined` (as
 * setas seguem os limites da própria lista do seletor).
 */
export function useMonthRange(params: MonthRangeContext): MonthRangeDto | undefined {
  return useQuery(monthRangeQueryOptions(params)).data;
}
