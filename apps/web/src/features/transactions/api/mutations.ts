import type {
  CategoryDto,
  CreateTransactionBody,
  MeResponse,
  TransactionDto,
  UpdateTransactionBody,
} from '@repo/shared';
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { toast } from '@/components/ui/toast';
import { categoryKeys } from '@/lib/api/categories';
import { invalidateAfterTransactionChange } from '@/lib/api/keys';
import {
  createTransaction,
  deleteTransaction,
  idsToRemove,
  insertSorted,
  inUpdateScope,
  matchesFilters,
  restoreLists,
  snapshotLists,
  transactionKeys,
  updateCachedLists,
  updateTransaction,
  type DeleteScope,
} from '@/lib/api/transactions';
import { errorMessage } from '@/lib/api-client';
import { PERSONAL_CONTEXT, type FinanceContext } from '@/lib/finance-context';

/** Procura a categoria nas listas em cache (para montar o item otimista). */
function cachedCategory(queryClient: QueryClient, ctx: FinanceContext, id: string) {
  for (const includeArchived of [false, true]) {
    const list = queryClient.getQueryData<CategoryDto[]>(categoryKeys.list(ctx, includeArchived));
    const found = list?.find((c) => c.id === id);
    if (found) return found;
  }
  return undefined;
}

const OPTIMISTIC_PREFIX = 'otimista-';
export const isOptimistic = (t: TransactionDto) => t.id.startsWith(OPTIMISTIC_PREFIX);

/** Item provisório (some quando a lista é buscada de novo). Parcelados não entram: a divisão é do servidor. */
function optimisticItem(
  body: CreateTransactionBody,
  me: MeResponse,
  queryClient: QueryClient,
): TransactionDto | undefined {
  if (body.installments) return undefined;
  const ctx: FinanceContext =
    body.context === 'household' && body.householdId
      ? { kind: 'household', householdId: body.householdId }
      : PERSONAL_CONTEXT;
  const category = cachedCategory(queryClient, ctx, body.categoryId);
  if (!category) return undefined;
  return {
    id: `${OPTIMISTIC_PREFIX}${String(Date.now())}`,
    context: body.context,
    householdId: body.context === 'household' ? (body.householdId ?? null) : null,
    type: body.type,
    amountCents: body.amountCents,
    occurredOn: body.occurredOn,
    description: body.description,
    paymentMethod: body.paymentMethod ?? null,
    bank: body.bank ?? null,
    category: {
      id: category.id,
      name: category.name,
      kind: category.kind,
      systemKey: category.systemKey,
      colorIndex: category.colorIndex,
      customColor: category.customColor,
    },
    paidByUserId: body.paidByUserId ?? null,
    createdByUserId: me.id,
    installment: null,
    recurringId: null,
  };
}

/** Lançar: o item aparece na hora nas listas compatíveis; resumos são buscados de novo. */
export function useCreateTransaction(me: MeResponse) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createTransaction,
    onMutate: async (body) => {
      await queryClient.cancelQueries({ queryKey: transactionKeys.lists() });
      const snapshot = snapshotLists(queryClient);
      const item = optimisticItem(body, me, queryClient);
      if (item) {
        updateCachedLists(queryClient, (items, filters) =>
          matchesFilters(item, filters) ? insertSorted(items, [item]) : items,
        );
      }
      return { snapshot };
    },
    onError: (_error, _body, context) => {
      if (context) restoreLists(queryClient, context.snapshot);
    },
    onSettled: () => invalidateAfterTransactionChange(queryClient),
  });
}

/**
 * Editar: troca o item nas listas em cache (parcelado em lote: as outras parcelas alcançadas
 * recebem os campos do lote); rollback se o servidor recusar. `onSettled` busca de novo lista,
 * compras parceladas, painel da compra, dashboard, casal e busca.
 */
export function useUpdateTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string;
      body: UpdateTransactionBody;
      previous: TransactionDto;
    }) => updateTransaction(id, body),
    onMutate: async ({ id, body, previous }) => {
      await queryClient.cancelQueries({ queryKey: transactionKeys.lists() });
      const snapshot = snapshotLists(queryClient);
      const detail = queryClient.getQueryData<TransactionDto>(transactionKeys.detail(id));
      // Campos que o lote também leva às outras parcelas (valor, data e tipo: só esta).
      const shared: Partial<TransactionDto> = {
        ...(body.description ? { description: body.description } : {}),
        ...(body.paymentMethod !== undefined ? { paymentMethod: body.paymentMethod } : {}),
        ...(body.bank !== undefined ? { bank: body.bank } : {}),
        ...(body.paidByUserId ? { paidByUserId: body.paidByUserId } : {}),
      };
      const next: TransactionDto = {
        ...previous,
        ...(body.type ? { type: body.type } : {}),
        ...(body.amountCents ? { amountCents: body.amountCents } : {}),
        ...(body.occurredOn ? { occurredOn: body.occurredOn } : {}),
        ...shared,
      };
      const scope = body.scope ?? 'this';
      updateCachedLists(queryClient, (items, filters) =>
        items
          .map((t) =>
            t.id === id ? next : inUpdateScope(previous, scope, t) ? { ...t, ...shared } : t,
          )
          .filter((t) => !inUpdateScope(previous, scope, t) || matchesFilters(t, filters)),
      );
      queryClient.setQueryData(transactionKeys.detail(id), next);
      return { snapshot, detail };
    },
    onError: (_error, { id }, context) => {
      if (!context) return;
      restoreLists(queryClient, context.snapshot);
      queryClient.setQueryData(transactionKeys.detail(id), context.detail);
    },
    onSuccess: ({ updatedCount: _count, ...updated }) => {
      queryClient.setQueryData<TransactionDto>(transactionKeys.detail(updated.id), updated);
    },
    onSettled: () => invalidateAfterTransactionChange(queryClient),
  });
}

/**
 * Excluir (parcelado: só esta ou esta e as próximas): some na hora; se falhar, volta e avisa.
 */
export function useDeleteTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ target, scope }: { target: TransactionDto; scope: DeleteScope }) =>
      deleteTransaction(target.id, scope),
    onMutate: async ({ target, scope }) => {
      await queryClient.cancelQueries({ queryKey: transactionKeys.lists() });
      const snapshot = snapshotLists(queryClient);
      updateCachedLists(queryClient, (items) => {
        const remove = idsToRemove(target, scope, items);
        return items.filter((t) => !remove.has(t.id));
      });
      return { snapshot };
    },
    onError: (error, _vars, context) => {
      if (context) restoreLists(queryClient, context.snapshot);
      toast({
        tone: 'error',
        title: 'Não foi possível excluir',
        description: errorMessage(error),
      });
    },
    onSuccess: (deletedIds) => {
      for (const id of deletedIds) {
        queryClient.removeQueries({ queryKey: transactionKeys.detail(id) });
      }
    },
    onSettled: () => invalidateAfterTransactionChange(queryClient),
  });
}
