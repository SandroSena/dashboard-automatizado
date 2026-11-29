import {
  balanceStatusSchema,
  startingBalanceResponseSchema,
  type BalanceStatusDto,
  type SetStartingBalanceBody,
  type StartingBalanceResponse,
} from '@repo/shared';
import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { queryRoots } from './keys';

/**
 * "Status financeiro" (ADR 0028): só pessoal, tudo pronto da API. A chave fica sob `dashboard`
 * para ser buscada de novo junto com o painel a cada lançamento (ver
 * `invalidateAfterTransactionChange`) e quando um recorrente muda.
 */
export const balanceStatusKeys = {
  all: () => [...queryRoots.dashboard, 'balance-status'] as const,
};

/** `GET /api/dashboard/balance-status` — sem parâmetros: sempre o mês corrente (São Paulo). */
export const balanceStatusQueryOptions = queryOptions({
  queryKey: balanceStatusKeys.all(),
  queryFn: ({ signal }): Promise<BalanceStatusDto> =>
    apiRequest('/api/dashboard/balance-status', { schema: balanceStatusSchema, signal }),
});

/** Âncora da seção "Ponto de partida do saldo" em Preferências (link do Status financeiro). */
export const STARTING_POINT_ANCHOR = 'ponto-de-partida';

/** Ponto de partida (Preferências). */
export const startingBalanceKeys = {
  all: ['starting-balance'] as const,
};

export const startingBalanceQueryOptions = queryOptions({
  queryKey: startingBalanceKeys.all,
  queryFn: ({ signal }): Promise<StartingBalanceResponse> =>
    apiRequest('/api/me/starting-balance', { schema: startingBalanceResponseSchema, signal }),
});

/** `PUT /api/me/starting-balance` (cria ou substitui; data futura → 422 em `date`). */
export function setStartingBalance(body: SetStartingBalanceBody): Promise<StartingBalanceResponse> {
  return apiRequest('/api/me/starting-balance', {
    method: 'PUT',
    body,
    schema: startingBalanceResponseSchema,
  });
}

/** `DELETE /api/me/starting-balance` (idempotente). */
export async function deleteStartingBalance(): Promise<void> {
  await apiRequest('/api/me/starting-balance', { method: 'DELETE' });
}

/** Depois de mudar o ponto de partida: ele e o status são buscados de novo. */
export async function invalidateAfterStartingBalanceChange(
  queryClient: QueryClient,
): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: startingBalanceKeys.all }),
    queryClient.invalidateQueries({ queryKey: balanceStatusKeys.all() }),
  ]);
}
