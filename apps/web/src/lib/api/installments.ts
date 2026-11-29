import {
  installmentPurchaseSchema,
  listInstallmentPurchasesResponseSchema,
  type BankFilter,
  type InstallmentPurchaseDto,
  type ListInstallmentPurchasesResponse,
  type PaymentMethod,
  type TransactionType,
} from '@repo/shared';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { toSearch } from '@/lib/finance-context';
import { queryRoots } from './keys';

/**
 * Compra parcelada inteira (`GET /api/transactions/installments/:groupId`): total, já passou,
 * falta pagar e o estado de cada parcela vêm prontos da API (ADR 0024). Fica sob a raiz
 * `transactions` para ser invalidada junto quando um lançamento muda.
 */
export const installmentPurchaseQueryOptions = (groupId: string) =>
  queryOptions({
    queryKey: [...queryRoots.transactions, 'installment-purchase', groupId] as const,
    queryFn: ({ signal }): Promise<InstallmentPurchaseDto> =>
      apiRequest(`/api/transactions/installments/${groupId}`, {
        schema: installmentPurchaseSchema,
        signal,
      }),
  });

/** Filtros da lista "Por compra" (espelham `listInstallmentPurchasesQuerySchema`). */
export interface InstallmentPurchaseFilters {
  context: 'all' | 'personal' | 'household';
  householdId?: string;
  from?: string;
  to?: string;
  categoryId?: string;
  type?: TransactionType;
  paymentMethod?: PaymentMethod;
  /** Banco da parcela de referência (`none` = pessoais sem banco). */
  bank?: BankFilter;
  q?: string;
}

/**
 * Compras parceladas agregadas (`GET /api/transactions/installment-purchases`): uma linha por
 * compra, com total, falta pagar e parcelas do período — e o "Falta pagar, ao todo" da API.
 */
export const installmentPurchasesInfiniteOptions = (
  filters: InstallmentPurchaseFilters,
  limit = 20,
) =>
  infiniteQueryOptions({
    queryKey: [...queryRoots.transactions, 'installment-purchases', { ...filters, limit }] as const,
    queryFn: ({ pageParam, signal }): Promise<ListInstallmentPurchasesResponse> =>
      apiRequest(
        `/api/transactions/installment-purchases${toSearch({ ...filters, limit, cursor: pageParam ?? undefined })}`,
        { schema: listInstallmentPurchasesResponseSchema, signal },
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
