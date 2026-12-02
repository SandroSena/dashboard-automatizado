import {
  listRecurringResponseSchema,
  previewRecurringResponseSchema,
  recurringChangeResponseSchema,
  recurringForecastDetailsSchema,
  recurringForecastSchema,
  recurringSchema,
  type CreateRecurringBody,
  type ListRecurringResponse,
  type PreviewRecurringBody,
  type PreviewRecurringResponse,
  type RecurringChangeResponse,
  type RecurringDto,
  type RecurringForecastDetailsDto,
  type RecurringForecastDto,
  type UpdateRecurringBody,
} from '@repo/shared';
import { queryOptions } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { contextKey, contextParams, toSearch, type FinanceContext } from '@/lib/finance-context';
import { queryRoots } from './keys';

/**
 * Recorrentes (ADR 0027; despesas e, no pessoal, receitas). Datas (`nextOccurrenceOn`, `nextOccurrences`), contagem de
 * lançamentos feitos e estado vêm prontos da API — o front só formata.
 */
export const recurringKeys = {
  lists: () => [...queryRoots.recurring, 'list'] as const,
  list: (ctx: FinanceContext) => [...recurringKeys.lists(), contextKey(ctx)] as const,
  detail: (id: string) => [...queryRoots.recurring, 'detail', id] as const,
};

/**
 * Ativos e cancelados do contexto (a tela separa os dois) e o resumo da API (`summary`: total
 * por mês dos ativos já iniciados e, no casal, "sua metade" — regra 50/50 do servidor).
 */
export const recurringListQueryOptions = (ctx: FinanceContext) =>
  queryOptions({
    queryKey: recurringKeys.list(ctx),
    queryFn: ({ signal }): Promise<ListRecurringResponse> =>
      apiRequest(`/api/recurring${toSearch({ ...contextParams(ctx), status: 'all' })}`, {
        schema: listRecurringResponseSchema,
        signal,
      }),
  });

/**
 * Prévia das datas sem gravar (`POST /api/recurring/preview`): criar (`dayOfMonth`/`startsOn`)
 * ou editar (`recurringId` + o que mudou). Cálculo todo no servidor.
 */
export function previewRecurring(
  body: PreviewRecurringBody,
  signal?: AbortSignal,
): Promise<PreviewRecurringResponse> {
  return apiRequest('/api/recurring/preview', {
    method: 'POST',
    body,
    schema: previewRecurringResponseSchema,
    ...(signal ? { signal } : {}),
  });
}

/** Um recorrente (editor do lançamento gerado, link direto `?recorrente=`). */
export const recurringQueryOptions = (id: string) =>
  queryOptions({
    queryKey: recurringKeys.detail(id),
    queryFn: ({ signal }): Promise<RecurringDto> =>
      apiRequest(`/api/recurring/${id}`, { schema: recurringSchema, signal }),
  });

export function createRecurring(body: CreateRecurringBody): Promise<RecurringChangeResponse> {
  return apiRequest('/api/recurring', {
    method: 'POST',
    body,
    schema: recurringChangeResponseSchema,
  });
}

export function updateRecurring(
  id: string,
  body: UpdateRecurringBody,
): Promise<RecurringChangeResponse> {
  return apiRequest(`/api/recurring/${id}`, {
    method: 'PATCH',
    body,
    schema: recurringChangeResponseSchema,
  });
}

export function cancelRecurring(id: string): Promise<RecurringDto> {
  return apiRequest(`/api/recurring/${id}/cancel`, { method: 'POST', schema: recurringSchema });
}

/**
 * "Previsto do mês" (§23.3) fica sob `dashboard`: é buscado de novo a cada lançamento (o gasto
 * até agora muda) e na troca de mês do painel; as mutações de recorrente invalidam `all()`.
 */
export const recurringForecastKeys = {
  all: () => [...queryRoots.dashboard, 'recurring-forecast'] as const,
};

/**
 * `GET /api/dashboard/recurring-forecast`: o que dos recorrentes ainda vai cair no mês e o fim do
 * mês com eles (somas, datas e metades da API). `consolidated` só no pessoal ("Com a minha parte
 * do casal"): entram os do casal pela parte de quem vê.
 */
export const recurringForecastQueryOptions = (
  ctx: FinanceContext,
  month: string,
  consolidated = false,
) =>
  queryOptions({
    queryKey: [...recurringForecastKeys.all(), contextKey(ctx), month, consolidated] as const,
    queryFn: ({ signal }): Promise<RecurringForecastDto> =>
      apiRequest(
        `/api/dashboard/recurring-forecast${toSearch({
          ...contextParams(ctx),
          month,
          ...(consolidated && ctx.kind === 'personal' ? { consolidated: true } : {}),
        })}`,
        { schema: recurringForecastSchema, signal },
      ),
  });

/**
 * `GET /api/dashboard/recurring-forecast/details` (mesma query): a conta completa do painel de
 * detalhes — totais + `spent`/`scheduled`/`recurring` com contagens e somas da API. Só é buscado
 * quando o painel abre; fica sob `recurringForecastKeys.all()` (e portanto sob `dashboard`), então
 * lançamentos e recorrentes o invalidam junto com o bloco.
 */
export const recurringForecastDetailsQueryOptions = (
  ctx: FinanceContext,
  month: string,
  consolidated = false,
) =>
  queryOptions({
    queryKey: [
      ...recurringForecastKeys.all(),
      'details',
      contextKey(ctx),
      month,
      consolidated,
    ] as const,
    queryFn: ({ signal }): Promise<RecurringForecastDetailsDto> =>
      apiRequest(
        `/api/dashboard/recurring-forecast/details${toSearch({
          ...contextParams(ctx),
          month,
          ...(consolidated && ctx.kind === 'personal' ? { consolidated: true } : {}),
        })}`,
        { schema: recurringForecastDetailsSchema, signal },
      ),
  });

/** Mensagens pt-BR dos conflitos (`code` estável da API). */
export const RECURRING_CONFLICT_MESSAGE: Record<string, string> = {
  recurring_canceled: 'Este recorrente foi cancelado e não pode mais ser alterado.',
};
