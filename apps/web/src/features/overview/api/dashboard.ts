import {
  consolidatedSchema,
  spendingByBankSchema,
  type SpendingByBankDto,
  monthlySeriesSchema,
  upcomingInstallmentsResponseSchema,
  type UpcomingInstallmentsDto,
  type ConsolidatedDto,
  type MonthlySeriesDto,
} from '@repo/shared';
import { queryOptions } from '@tanstack/react-query';
import type { z } from 'zod';
import { queryRoots } from '@/lib/api/keys';
import { apiRequest } from '@/lib/api-client';
import { contextKey, contextParams, toSearch, type FinanceContext } from '@/lib/finance-context';

export {
  summaryQueryOptions,
  dailyQueryOptions,
  spendingByCategoryQueryOptions,
  topExpensesQueryOptions,
} from '@/lib/api/dashboard-month';

const key = (kind: string, ctx: FinanceContext, month: string) =>
  [...queryRoots.dashboard, kind, contextKey(ctx), month] as const;

const get = <S extends z.ZodType>(path: string, schema: S, signal: AbortSignal) =>
  apiRequest(path, { schema, signal });

/** 12 meses terminando em `month`. */
export const evolutionQueryOptions = (ctx: FinanceContext, month: string) =>
  queryOptions({
    queryKey: key('evolution', ctx, month),
    queryFn: ({ signal }): Promise<MonthlySeriesDto> =>
      get(
        `/api/dashboard/evolution${toSearch({ ...contextParams(ctx), month })}`,
        monthlySeriesSchema,
        signal,
      ),
  });

/** 6 meses terminando em `month`. */
export const cashFlowQueryOptions = (ctx: FinanceContext, month: string) =>
  queryOptions({
    queryKey: key('cash-flow', ctx, month),
    queryFn: ({ signal }): Promise<MonthlySeriesDto> =>
      get(
        `/api/dashboard/cash-flow${toSearch({ ...contextParams(ctx), month })}`,
        monthlySeriesSchema,
        signal,
      ),
  });

/** Consolidado pessoal (só do dono): pessoais + 50% do casal, calculado pela API. */
export const consolidatedQueryOptions = (month: string) =>
  queryOptions({
    queryKey: [...queryRoots.dashboard, 'consolidated', month] as const,
    queryFn: ({ signal }): Promise<ConsolidatedDto> =>
      get(`/api/dashboard/consolidated${toSearch({ month })}`, consolidatedSchema, signal),
  });

/** Próximas parcelas (despesas parceladas a vencer): totais por mês e itens prontos da API. */
export const upcomingInstallmentsQueryOptions = (ctx: FinanceContext) =>
  queryOptions({
    queryKey: [...queryRoots.dashboard, 'upcoming-installments', contextKey(ctx)] as const,
    queryFn: ({ signal }): Promise<UpcomingInstallmentsDto> =>
      get(
        `/api/dashboard/upcoming-installments${toSearch(contextParams(ctx))}`,
        upcomingInstallmentsResponseSchema,
        signal,
      ),
  });

/**
 * Gastos por banco do mês (§22): **sempre pessoal** — o casal não tem banco, e nem a metade do
 * casal entra (mesmo com "Com a minha parte do casal" ligado). Totais e % vêm da API.
 */
export const spendingByBankQueryOptions = (month: string) =>
  queryOptions({
    queryKey: [...queryRoots.dashboard, 'spending-by-bank', 'personal', month] as const,
    queryFn: ({ signal }): Promise<SpendingByBankDto> =>
      get(
        `/api/dashboard/spending-by-bank${toSearch({ context: 'personal', month })}`,
        spendingByBankSchema,
        signal,
      ),
  });
