import { dayOfMonthSchema, isoDateSchema, type PreviewRecurringBody } from '@repo/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { queryRoots } from '@/lib/api/keys';
import { previewRecurring } from '@/lib/api/recurring';

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebounced(value);
    }, ms);
    return () => {
      window.clearTimeout(t);
    };
  }, [value, ms]);
  return debounced;
}

/** Corpo da prévia a partir do que foi digitado; `null` = dia vazio/inválido (sem pedir nada). */
export function previewBody(input: {
  dayOfMonth: string;
  startsOn: string;
  /** Editar: o recorrente e só os campos de data que mudaram. */
  edit?: { recurringId: string; dayChanged: boolean; startChanged: boolean };
}): PreviewRecurringBody | null {
  const day = input.dayOfMonth.trim() === '' ? Number.NaN : Number(input.dayOfMonth);
  if (!dayOfMonthSchema.safeParse(day).success) return null;
  const start = isoDateSchema.safeParse(input.startsOn).success ? input.startsOn : undefined;
  if (input.edit) {
    return {
      recurringId: input.edit.recurringId,
      ...(input.edit.dayChanged ? { dayOfMonth: day } : {}),
      ...(input.edit.startChanged && start ? { startsOn: start } : {}),
    };
  }
  return { dayOfMonth: day, ...(start ? { startsOn: start } : {}) };
}

/**
 * Prévia das próximas datas (`POST /api/recurring/preview`, nada é gravado nem calculado aqui):
 * espera ~300ms depois da última digitação e mantém a prévia anterior enquanto busca (sem
 * skeleton nem "Calculando…"). Erro → sem prévia, em silêncio (nunca bloqueia o envio).
 */
export function useRecurringPreview(body: PreviewRecurringBody | null) {
  // Debounce sobre o texto do corpo (objeto novo a cada render não reinicia a espera).
  const debounced = useDebounced(body ? JSON.stringify(body) : null, 300);
  const query = useQuery({
    queryKey: [...queryRoots.recurring, 'preview', debounced] as const,
    queryFn: ({ signal }) =>
      previewRecurring(debounced ? (JSON.parse(debounced) as PreviewRecurringBody) : {}, signal),
    enabled: debounced !== null,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 60_000,
  });
  if (body === null || query.isError) return undefined;
  return query.data;
}
