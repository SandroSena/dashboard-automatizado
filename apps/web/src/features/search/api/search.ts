import {
  searchResponseSchema,
  type HouseholdMemberDto,
  type MeResponse,
  type SearchResponse,
  type TransactionDto,
} from '@repo/shared';
import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { SearchResult, SearchResults, SearchStatus } from '@/components/layout/search-field';
import type { ChartColorIndex } from '@/components/ui/data-table';
import { apiRequest } from '@/lib/api-client';

/** Mínimo do contrato (`searchQuerySchema.q`: 2 caracteres). */
export const SEARCH_MIN_LENGTH = 2;
/** Itens por grupo no overlay do cabeçalho. */
export const SEARCH_LIMIT = 5;

export const searchQueryOptions = (q: string) =>
  queryOptions({
    queryKey: ['search', { q, limit: SEARCH_LIMIT }] as const,
    queryFn: ({ signal }): Promise<SearchResponse> =>
      apiRequest(
        `/api/search?${new URLSearchParams({ q, limit: String(SEARCH_LIMIT) }).toString()}`,
        { schema: searchResponseSchema, signal },
      ),
    staleTime: 30 * 1000,
  });

const toColor = (index: number): ChartColorIndex =>
  (index >= 1 && index <= 8 ? index : 1) as ChartColorIndex;

/** "você pagou" · "Laura pagou" · "Laura (ex-membro) pagou" — do ponto de vista de quem vê. */
export function paidByLabel(member: HouseholdMemberDto | undefined): string {
  if (!member) return 'ex-membro pagou';
  if (member.isCurrentUser) return 'você pagou';
  return member.former ? `${member.displayName} (ex-membro) pagou` : `${member.displayName} pagou`;
}

function toResult(
  t: TransactionDto,
  scope: SearchResult['scope'],
  members: readonly HouseholdMemberDto[],
): SearchResult {
  const payer = t.paidByUserId ? members.find((m) => m.userId === t.paidByUserId) : undefined;
  return {
    id: t.id,
    date: t.occurredOn,
    description: t.description,
    categoryName: t.category.name,
    categoryColor: toColor(t.category.colorIndex),
    // Formatação: despesa com sinal negativo (o valor vem positivo + `type`).
    amountCents: t.type === 'expense' ? -t.amountCents : t.amountCents,
    scope,
    ...(scope === 'couple'
      ? { paidBy: { label: paidByLabel(payer), member: payer?.joinOrder === 2 ? 2 : 1 } }
      : {}),
  };
}

/** Resposta da API → grupos do SearchField (o total vem pronto do servidor). */
export function toSearchResults(data: SearchResponse, me: MeResponse): SearchResults {
  return {
    personal: data.personal.items.map((t) => toResult(t, 'personal', [])),
    couple: data.households.flatMap((h) => {
      const members = me.households.find((x) => x.id === h.householdId)?.members ?? [];
      return h.items.map((t) => toResult(t, 'couple', members));
    }),
    total: data.total,
  };
}

/** Estado da busca do cabeçalho: termo (já com debounce do SearchField) → status + grupos. */
export function useTransactionSearch(me: MeResponse) {
  const [term, setTerm] = useState('');
  const q = term.trim();
  const enabled = q.length >= SEARCH_MIN_LENGTH;
  const query = useQuery({
    ...searchQueryOptions(q),
    enabled,
    placeholderData: keepPreviousData,
  });

  let status: SearchStatus = 'idle';
  if (enabled) {
    if (query.isError) status = 'error';
    else if (query.isPending || query.isPlaceholderData) status = 'loading';
    else status = 'success';
  }
  return {
    status,
    results: enabled && query.data ? toSearchResults(query.data, me) : undefined,
    onQueryChange: setTerm,
    onRetry: () => {
      void query.refetch();
    },
  };
}
