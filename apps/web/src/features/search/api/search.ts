import {
  searchResponseSchema,
  type HouseholdMemberDto,
  type MeResponse,
  type SearchResponse,
  type SearchResultDto,
  type TransactionDto,
} from '@repo/shared';
import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { SearchResult, SearchResults, SearchStatus } from '@/components/layout/search-field';
import { apiRequest } from '@/lib/api-client';
import { formatDateShort } from '@/lib/format';
import { categoryMarks, markOf, type CategoryMark } from '@/lib/category-marks';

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
  marks: Map<string, CategoryMark>,
): SearchResult {
  const payer = t.paidByUserId ? members.find((m) => m.userId === t.paidByUserId) : undefined;
  return {
    id: t.id,
    date: t.occurredOn,
    description: t.description,
    categoryName: t.category.name,
    categoryColor: markOf(marks, t.category.id),
    // Formatação: despesa com sinal negativo (o valor vem positivo + `type`).
    amountCents: t.type === 'expense' ? -t.amountCents : t.amountCents,
    scope,
    ...(scope === 'couple'
      ? { paidBy: { label: paidByLabel(payer), member: payer?.joinOrder === 2 ? 2 : 1 } }
      : {}),
  };
}

/**
 * Fase 6: as parcelas de uma mesma compra chegam da API como **um** resultado (`purchase`,
 * com total e próxima parcela prontos), que abre o painel da compra; lançamentos avulsos
 * continuam um por linha. A busca continua só procurando — nada é criado nem interpretado.
 */
/** "de 08 set a 08 jun/27": o ano só aparece no fim quando muda. */
export function purchaseRange(first: string, last: string): string {
  const year = first.slice(0, 4) === last.slice(0, 4) ? '' : `/${last.slice(2, 4)}`;
  return `de ${formatDateShort(first)} a ${formatDateShort(last)}${year}`;
}

function fromResult(r: SearchResultDto, toOne: (t: TransactionDto) => SearchResult): SearchResult {
  const base = toOne(r.transaction);
  const p = r.purchase;
  if (!p) return base;
  const sign = r.transaction.type === 'expense' ? -1 : 1;
  return {
    ...base,
    id: `compra-${p.groupId}`,
    description: p.description,
    purchase: {
      groupId: p.groupId,
      installments: p.installmentTotal,
      totalCents: sign * p.totalCents,
      range: purchaseRange(p.firstDate, p.lastDate),
      ...(p.next
        ? {
            next: {
              date: p.next.occurredOn,
              number: p.next.number,
              amountCents: sign * p.next.amountCents,
            },
          }
        : {}),
    },
  };
}

/** Resposta da API → grupos do SearchField (o total vem pronto do servidor). */
export function toSearchResults(data: SearchResponse, me: MeResponse): SearchResults {
  // Uma lista só: a mesma cor não se repete entre categorias diferentes (§16).
  const marks = categoryMarks(
    [...data.personal.results, ...data.households.flatMap((h) => h.results)].map(
      (r) => r.transaction.category,
    ),
  );
  return {
    personal: data.personal.results.map((r) =>
      fromResult(r, (t) => toResult(t, 'personal', [], marks)),
    ),
    couple: data.households.flatMap((h) => {
      const members = me.households.find((x) => x.id === h.householdId)?.members ?? [];
      return h.results.map((r) => fromResult(r, (t) => toResult(t, 'couple', members, marks)));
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
