import type { TransactionDto } from '@repo/shared';
import { useEffect, useRef, useState } from 'react';
import { motionMs } from '@/lib/motion';

const OPTIMISTIC_PREFIX = 'otimista-';

/** Mesma compra? (o item otimista some e volta com o id do servidor). */
const sameEntry = (a: TransactionDto, b: TransactionDto) =>
  a.description === b.description &&
  a.amountCents === b.amountCents &&
  a.occurredOn === b.occurredOn &&
  a.type === b.type;

/**
 * Ids que acabaram de aparecer numa lista (redesenho premium, Fase 2): depois do primeiro render
 * com dados, todo id novo — de um lançamento pelo formulário ou de uma revalidação — vira
 * "fresco" por ~1,4s (`--motion-duration-highlight`). O item otimista que volta do servidor com
 * outro id não acende de novo. Trocar `resetKey` (ex.: o mês) recomeça sem animar.
 */
export function useFreshIds(
  items: readonly TransactionDto[] | undefined,
  resetKey: string,
): ReadonlySet<string> {
  const known = useRef<{ key: string; items: readonly TransactionDto[] } | null>(null);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (!items) return;
    const prev = known.current;
    known.current = { key: resetKey, items };
    if (!prev || prev.key !== resetKey) return;
    const before = new Set(prev.items.map((t) => t.id));
    const gone = prev.items.filter(
      (t) => t.id.startsWith(OPTIMISTIC_PREFIX) && !items.some((i) => i.id === t.id),
    );
    const added = items.filter((t) => {
      if (before.has(t.id)) return false;
      const twin = gone.findIndex((g) => sameEntry(g, t));
      if (twin >= 0) {
        gone.splice(twin, 1);
        return false;
      }
      return true;
    });
    if (added.length === 0) return;
    const ids = new Set(added.map((t) => t.id));
    setFresh(ids);
    const timer = window.setTimeout(
      () => {
        setFresh(new Set());
      },
      motionMs('highlight') + 100,
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [items, resetKey]);

  return fresh;
}
