import type {
  CategoryDto,
  CreateRecurringBody,
  ListRecurringResponse,
  RecurringDto,
  UpdateRecurringBody,
} from '@repo/shared';
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { toast } from '@/components/ui/toast';
import { balanceStatusKeys } from '@/lib/api/balance-status';
import { categoryKeys } from '@/lib/api/categories';
import { invalidateAfterTransactionChange, queryRoots } from '@/lib/api/keys';
import {
  cancelRecurring,
  createRecurring,
  recurringForecastKeys,
  recurringKeys,
  updateRecurring,
} from '@/lib/api/recurring';
import { errorMessage } from '@/lib/api-client';
import { PERSONAL_CONTEXT, type FinanceContext } from '@/lib/finance-context';

type Snapshot = [readonly unknown[], unknown][];

/** Guarda as listas e o detalhe em cache (para o rollback). */
function snapshot(queryClient: QueryClient, id: string): Snapshot {
  return [
    ...queryClient.getQueriesData({ queryKey: recurringKeys.lists() }),
    [recurringKeys.detail(id), queryClient.getQueryData(recurringKeys.detail(id))],
  ];
}

function restore(queryClient: QueryClient, saved: Snapshot | undefined) {
  for (const [key, data] of saved ?? []) queryClient.setQueryData(key, data);
}

/** Troca um recorrente nas listas e no detalhe em cache. */
function patchCached(
  queryClient: QueryClient,
  id: string,
  patch: (r: RecurringDto) => RecurringDto,
) {
  queryClient.setQueriesData<ListRecurringResponse>({ queryKey: recurringKeys.lists() }, (list) =>
    list ? { ...list, items: list.items.map((r) => (r.id === id ? patch(r) : r)) } : list,
  );
  queryClient.setQueryData<RecurringDto>(recurringKeys.detail(id), (r) => (r ? patch(r) : r));
}

function cachedCategory(queryClient: QueryClient, r: RecurringDto, id: string) {
  const ctx: FinanceContext =
    r.context === 'household' && r.householdId
      ? { kind: 'household', householdId: r.householdId }
      : PERSONAL_CONTEXT;
  for (const includeArchived of [false, true]) {
    const found = queryClient
      .getQueryData<CategoryDto[]>(categoryKeys.list(ctx, includeArchived))
      ?.find((c) => c.id === id);
    if (found) return found;
  }
  return undefined;
}

/**
 * Depois de criar/alterar/cancelar: a lista de recorrentes, o "Previsto do mês" do painel, o
 * Status financeiro e, se a API já lançou a cobrança de hoje (`generated`), lançamentos, resumos
 * e saldo do casal são buscados de novo.
 */
async function invalidate(queryClient: QueryClient, generated: number) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryRoots.recurring }),
    queryClient.invalidateQueries({ queryKey: recurringForecastKeys.all() }),
    // Status financeiro: o previsto do mês inclui os recorrentes ainda não gerados.
    queryClient.invalidateQueries({ queryKey: balanceStatusKeys.all() }),
    generated > 0 ? invalidateAfterTransactionChange(queryClient) : undefined,
  ]);
}

/**
 * Criar: sem item otimista — as datas (próxima cobrança, prévia) são calculadas pelo servidor,
 * então a linha só aparece com a resposta (o botão mostra que está salvando).
 */
export function useCreateRecurring() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateRecurringBody) => createRecurring(body),
    onSuccess: async (res) => {
      queryClient.setQueryData(recurringKeys.detail(res.recurring.id), res.recurring);
      await invalidate(queryClient, res.generated.length);
    },
  });
}

/**
 * Alterar: os campos simples mudam na hora nas listas em cache; rollback se o servidor recusar.
 * A resposta (com a próxima cobrança recalculada) substitui o item.
 */
export function useUpdateRecurring() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateRecurringBody; previous: RecurringDto }) =>
      updateRecurring(id, body),
    onMutate: async ({ id, body, previous }) => {
      await queryClient.cancelQueries({ queryKey: queryRoots.recurring });
      const saved = snapshot(queryClient, id);
      const category = body.categoryId
        ? cachedCategory(queryClient, previous, body.categoryId)
        : undefined;
      patchCached(queryClient, id, (r) => ({
        ...r,
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.amountCents !== undefined ? { amountCents: body.amountCents } : {}),
        ...(body.paymentMethod !== undefined ? { paymentMethod: body.paymentMethod } : {}),
        ...(body.bank !== undefined ? { bank: body.bank } : {}),
        ...(category
          ? {
              category: {
                id: category.id,
                name: category.name,
                kind: category.kind,
                systemKey: category.systemKey,
                colorIndex: category.colorIndex,
                customColor: category.customColor,
              },
            }
          : {}),
      }));
      return { saved };
    },
    onError: (_error, _vars, context) => {
      restore(queryClient, context?.saved);
    },
    onSuccess: (res) => {
      patchCached(queryClient, res.recurring.id, () => res.recurring);
    },
    onSettled: (res) => invalidate(queryClient, res?.generated.length ?? 0),
  });
}

/**
 * Cancelar: a linha vai para "Cancelados" na hora; rollback + aviso se o servidor recusar.
 * Os lançamentos já feitos continuam (nada muda nas outras listas).
 */
export function useCancelRecurring() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (target: RecurringDto) => cancelRecurring(target.id),
    onMutate: async (target) => {
      await queryClient.cancelQueries({ queryKey: queryRoots.recurring });
      const saved = snapshot(queryClient, target.id);
      patchCached(queryClient, target.id, (r) => ({
        ...r,
        status: 'canceled',
        canceledAt: new Date().toISOString(),
        nextOccurrenceOn: null,
        nextOccurrences: [],
      }));
      return { saved };
    },
    onError: (error, target, context) => {
      restore(queryClient, context?.saved);
      toast({
        tone: 'error',
        title: `Não foi possível cancelar ${target.description}`,
        description: errorMessage(error),
      });
    },
    onSuccess: (r) => {
      patchCached(queryClient, r.id, () => r);
    },
    onSettled: () => invalidate(queryClient, 0),
  });
}
