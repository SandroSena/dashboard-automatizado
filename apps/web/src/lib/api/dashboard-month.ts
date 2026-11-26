import {
  monthlySummarySchema,
  type MonthlySummaryDto,
  dailyBreakdownSchema,
  spendingByCategorySchema,
  topExpensesSchema,
  type DailyBreakdownDto,
  type SpendingByCategoryDto,
} from '@repo/shared';
import { queryOptions } from '@tanstack/react-query';
import type { z } from 'zod';
import { apiRequest } from '@/lib/api-client';
import { contextKey, contextParams, toSearch, type FinanceContext } from '@/lib/finance-context';
import { queryRoots } from './keys';

/**
 * Consultas do "mês em foco" (Fase 7, ADR 0025) usadas pelo painel pessoal **e** pelo do casal
 * (Ritmo, Dias, Destaques). Ficam sob `dashboard` para serem buscadas de novo a cada lançamento.
 */

export type TopExpensesDto = z.infer<typeof topExpensesSchema>;

const key = (kind: string, ctx: FinanceContext, month: string) =>
  [...queryRoots.dashboard, kind, contextKey(ctx), month] as const;

/**
 * Resumo do mês: recebido, gasto, saldo, taxa de poupança e variação (tudo da API). Usado pelo
 * painel e pela frase do topo de Lançamentos.
 */
export const summaryQueryOptions = (ctx: FinanceContext, month: string) =>
  queryOptions({
    queryKey: key('summary', ctx, month),
    queryFn: ({ signal }): Promise<MonthlySummaryDto> =>
      apiRequest(`/api/dashboard/summary${toSearch({ ...contextParams(ctx), month })}`, {
        schema: monthlySummarySchema,
        signal,
      }),
  });

/** `GET /api/dashboard/daily`: o mês dia a dia, semanas, dia que mais pesou e estimativa. */
export const dailyQueryOptions = (ctx: FinanceContext, month: string) =>
  queryOptions({
    queryKey: key('daily', ctx, month),
    queryFn: ({ signal }): Promise<DailyBreakdownDto> =>
      apiRequest(`/api/dashboard/daily${toSearch({ ...contextParams(ctx), month })}`, {
        schema: dailyBreakdownSchema,
        signal,
      }),
  });

export const spendingByCategoryQueryOptions = (ctx: FinanceContext, month: string) =>
  queryOptions({
    queryKey: key('spending-by-category', ctx, month),
    queryFn: ({ signal }): Promise<SpendingByCategoryDto> =>
      apiRequest(
        `/api/dashboard/spending-by-category${toSearch({ ...contextParams(ctx), month })}`,
        { schema: spendingByCategorySchema, signal },
      ),
  });

export const topExpensesQueryOptions = (ctx: FinanceContext, month: string, limit = 5) =>
  queryOptions({
    queryKey: [...key('top-expenses', ctx, month), limit] as const,
    queryFn: ({ signal }): Promise<TopExpensesDto> =>
      apiRequest(
        `/api/dashboard/top-expenses${toSearch({ ...contextParams(ctx), month, limit })}`,
        { schema: topExpensesSchema, signal },
      ),
  });
