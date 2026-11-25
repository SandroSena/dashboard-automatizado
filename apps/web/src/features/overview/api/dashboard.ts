import {
  consolidatedSchema,
  monthlySeriesSchema,
  monthlySummarySchema,
  spendingByCategorySchema,
  topExpensesSchema,
  upcomingInstallmentsResponseSchema,
  type UpcomingInstallmentsDto,
  type ConsolidatedDto,
  type MonthlySeriesDto,
  type MonthlySummaryDto,
  type SpendingByCategoryDto,
} from '@repo/shared';
import { queryOptions } from '@tanstack/react-query';
import type { z } from 'zod';
import { queryRoots } from '@/lib/api/keys';
import { apiRequest } from '@/lib/api-client';
import { contextKey, contextParams, toSearch, type FinanceContext } from '@/lib/finance-context';

type TopExpensesDto = z.infer<typeof topExpensesSchema>;

const key = (kind: string, ctx: FinanceContext, month: string) =>
  [...queryRoots.dashboard, kind, contextKey(ctx), month] as const;

const get = <S extends z.ZodType>(path: string, schema: S, signal: AbortSignal) =>
  apiRequest(path, { schema, signal });

/** Resumo do mês: recebido, gasto, saldo, taxa de poupança e variação (tudo da API). */
export const summaryQueryOptions = (ctx: FinanceContext, month: string) =>
  queryOptions({
    queryKey: key('summary', ctx, month),
    queryFn: ({ signal }): Promise<MonthlySummaryDto> =>
      get(
        `/api/dashboard/summary${toSearch({ ...contextParams(ctx), month })}`,
        monthlySummarySchema,
        signal,
      ),
  });

export const spendingByCategoryQueryOptions = (ctx: FinanceContext, month: string) =>
  queryOptions({
    queryKey: key('spending-by-category', ctx, month),
    queryFn: ({ signal }): Promise<SpendingByCategoryDto> =>
      get(
        `/api/dashboard/spending-by-category${toSearch({ ...contextParams(ctx), month })}`,
        spendingByCategorySchema,
        signal,
      ),
  });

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

export const topExpensesQueryOptions = (ctx: FinanceContext, month: string, limit = 5) =>
  queryOptions({
    queryKey: [...key('top-expenses', ctx, month), limit] as const,
    queryFn: ({ signal }): Promise<TopExpensesDto> =>
      get(
        `/api/dashboard/top-expenses${toSearch({ ...contextParams(ctx), month, limit })}`,
        topExpensesSchema,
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
