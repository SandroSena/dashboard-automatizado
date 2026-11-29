import {
  createTransactionResponseSchema,
  deleteTransactionResponseSchema,
  listTransactionsResponseSchema,
  transactionSchema,
  updateTransactionResponseSchema,
  type BankFilter,
  type CreateTransactionBody,
  type ListTransactionsResponse,
  type PaymentMethod,
  type TransactionDto,
  type TransactionType,
  type UpdateTransactionBody,
  type UpdateTransactionResponse,
  type UpdateTransactionScope,
} from '@repo/shared';
import {
  infiniteQueryOptions,
  queryOptions,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { toSearch } from '@/lib/finance-context';
import { queryRoots } from './keys';

/** Filtros da lista (espelham `listTransactionsQuerySchema`). */
export interface TransactionFilters {
  context: 'all' | 'personal' | 'household';
  householdId?: string;
  from?: string;
  to?: string;
  categoryId?: string;
  type?: TransactionType;
  paymentMethod?: PaymentMethod;
  /** Banco (`none` = pessoais antigos, sem banco — nunca os do casal). */
  bank?: BankFilter;
  /** Só no casal: quem pagou. */
  paidByUserId?: string;
  q?: string;
  /** `only` = só lançamentos parcelados (Fase 6, filtro "Só parcelados"). */
  installments?: 'only';
  /** Só os gerados por este recorrente (ADR 0027; "Ver lançamentos" do recorrente). */
  recurringId?: string;
}

export const transactionKeys = {
  lists: () => [...queryRoots.transactions, 'list'] as const,
  list: (filters: TransactionFilters, limit: number) =>
    [...queryRoots.transactions, 'list', { ...filters, limit }] as const,
  detail: (id: string) => [...queryRoots.transactions, 'detail', id] as const,
};

export type TransactionPages = InfiniteData<ListTransactionsResponse, string | null>;

/** Lista paginada por cursor (data desc). */
export const transactionsInfiniteOptions = (filters: TransactionFilters, limit = 50) =>
  infiniteQueryOptions({
    queryKey: transactionKeys.list(filters, limit),
    queryFn: ({ pageParam, signal }): Promise<ListTransactionsResponse> =>
      apiRequest(
        `/api/transactions${toSearch({ ...filters, limit, cursor: pageParam ?? undefined })}`,
        { schema: listTransactionsResponseSchema, signal },
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

export const transactionQueryOptions = (id: string) =>
  queryOptions({
    queryKey: transactionKeys.detail(id),
    queryFn: ({ signal }): Promise<TransactionDto> =>
      apiRequest(`/api/transactions/${id}`, { schema: transactionSchema, signal }),
  });

export function createTransaction(body: CreateTransactionBody): Promise<TransactionDto[]> {
  return apiRequest('/api/transactions', {
    method: 'POST',
    body,
    schema: createTransactionResponseSchema,
  }).then((r) => r.items);
}

/**
 * Editar. Parcelado: `body.scope` = só esta (padrão), esta e as próximas ou todas; a resposta
 * traz o lançamento pedido + `updatedCount` (quantas parcelas mudaram).
 */
export function updateTransaction(
  id: string,
  body: UpdateTransactionBody,
): Promise<UpdateTransactionResponse> {
  return apiRequest(`/api/transactions/${id}`, {
    method: 'PATCH',
    body,
    schema: updateTransactionResponseSchema,
  });
}

export type DeleteScope = 'this' | 'following';

export function deleteTransaction(id: string, scope: DeleteScope = 'this'): Promise<string[]> {
  return apiRequest(`/api/transactions/${id}?scope=${scope}`, {
    method: 'DELETE',
    schema: deleteTransactionResponseSchema,
  }).then((r) => r.deletedIds);
}

// ─── Atualização otimista das listas em cache ───────────────────────────────────────────

/** O lançamento entra nesta lista? (mesmos critérios do servidor, só para o cache local). */
export function matchesFilters(t: TransactionDto, f: TransactionFilters): boolean {
  if (f.context === 'personal' && t.context !== 'personal') return false;
  if (f.context === 'household' && (t.context !== 'household' || t.householdId !== f.householdId))
    return false;
  if (f.from && t.occurredOn < f.from) return false;
  if (f.to && t.occurredOn > f.to) return false;
  if (f.categoryId && t.category.id !== f.categoryId) return false;
  if (f.type && t.type !== f.type) return false;
  if (f.paymentMethod && t.paymentMethod !== f.paymentMethod) return false;
  // Filtro por banco: só pessoais ("Sem banco" = pessoal antigo; o casal nunca entra).
  if (f.bank && (t.context !== 'personal' || t.bank !== (f.bank === 'none' ? null : f.bank)))
    return false;
  if (f.paidByUserId && t.paidByUserId !== f.paidByUserId) return false;
  if (f.installments === 'only' && !t.installment) return false;
  if (f.recurringId && t.recurringId !== f.recurringId) return false;
  if (f.q && !t.description.toLocaleLowerCase('pt-BR').includes(f.q.toLocaleLowerCase('pt-BR')))
    return false;
  return true;
}

function filtersOf(key: readonly unknown[]): TransactionFilters | undefined {
  const f = key[2];
  return typeof f === 'object' && f !== null ? (f as TransactionFilters) : undefined;
}

/** Aplica `update` em todas as listas em cache (cada uma com seus filtros). */
export function updateCachedLists(
  queryClient: QueryClient,
  update: (items: TransactionDto[], filters: TransactionFilters) => TransactionDto[],
): void {
  for (const [key, data] of queryClient.getQueriesData<TransactionPages>({
    queryKey: transactionKeys.lists(),
  })) {
    const filters = filtersOf(key);
    if (!data || !filters) continue;
    const pages = data.pages.map((page) => ({ ...page, items: update(page.items, filters) }));
    queryClient.setQueryData<TransactionPages>(key, { ...data, pages });
  }
}

/** Ordem da lista: data desc (empate: mantém a ordem relativa). */
export function insertSorted(items: TransactionDto[], added: TransactionDto[]): TransactionDto[] {
  const all = [...added, ...items];
  return all.sort((a, b) =>
    a.occurredOn < b.occurredOn ? 1 : a.occurredOn > b.occurredOn ? -1 : 0,
  );
}

/** Snapshot das listas (para rollback em `onError`). */
export function snapshotLists(queryClient: QueryClient) {
  return queryClient.getQueriesData<TransactionPages>({ queryKey: transactionKeys.lists() });
}

export function restoreLists(
  queryClient: QueryClient,
  snapshot: ReturnType<typeof snapshotLists>,
): void {
  for (const [key, data] of snapshot) queryClient.setQueryData(key, data);
}

/**
 * A edição em lote alcança `t`? (só para o cache local): `following` = mesma compra e número ≥ o
 * desta; `all` = a compra inteira; `this` (ou não parcelado) = só ela.
 */
export function inUpdateScope(
  target: TransactionDto,
  scope: UpdateTransactionScope,
  t: TransactionDto,
): boolean {
  if (t.id === target.id) return true;
  const inst = target.installment;
  if (scope === 'this' || !inst || t.installment?.groupId !== inst.groupId) return false;
  return scope === 'all' || t.installment.number >= inst.number;
}

/** Ids removidos por "esta e as próximas" numa série parcelada (para o cache local). */
export function idsToRemove(
  target: TransactionDto,
  scope: DeleteScope,
  items: readonly TransactionDto[],
): Set<string> {
  if (scope === 'this' || !target.installment) return new Set([target.id]);
  const { groupId, number } = target.installment;
  return new Set(
    items
      .filter((t) => t.installment?.groupId === groupId && t.installment.number >= number)
      .map((t) => t.id)
      .concat(target.id),
  );
}
