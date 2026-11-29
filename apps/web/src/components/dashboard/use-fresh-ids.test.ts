import type { TransactionDto } from '@repo/shared';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useFreshIds } from './use-fresh-ids';

const tx = (id: string, description = id): TransactionDto => ({
  id,
  context: 'personal',
  householdId: null,
  type: 'expense',
  amountCents: 4590,
  occurredOn: '2026-11-26',
  description,
  paymentMethod: null,
  bank: null,
  category: {
    id: '0193a000-0000-7000-8000-000000000001',
    name: 'Restaurantes',
    kind: 'expense',
    systemKey: null,
    colorIndex: 1,
    customColor: null,
  },
  paidByUserId: null,
  createdByUserId: '0193a000-0000-7000-8000-0000000000aa',
  installment: null,
  recurringId: null,
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useFreshIds (lançamento novo em "Lançamentos recentes")', () => {
  it('no primeiro render nada anima; um id novo acende por ~1,4s', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ items }) => useFreshIds(items, '2026-11'), {
      initialProps: { items: [tx('a'), tx('b')] },
    });
    expect(result.current.size).toBe(0);
    rerender({ items: [tx('c'), tx('a'), tx('b')] });
    expect([...result.current]).toEqual(['c']);
    act(() => {
      vi.advanceTimersByTime(1600);
    });
    expect(result.current.size).toBe(0);
  });

  it('o item otimista que volta do servidor com outro id não acende de novo', () => {
    const { result, rerender } = renderHook(({ items }) => useFreshIds(items, '2026-11'), {
      initialProps: { items: [tx('a')] },
    });
    rerender({ items: [tx('otimista-1', 'iFood'), tx('a')] });
    expect([...result.current]).toEqual(['otimista-1']);
    rerender({ items: [tx('0193a000-real', 'iFood'), tx('a')] });
    expect(result.current.has('0193a000-real')).toBe(false);
  });

  it('trocar de mês recomeça sem animar', () => {
    const { result, rerender } = renderHook(({ items, key }) => useFreshIds(items, key), {
      initialProps: { items: [tx('a')], key: '2026-11' },
    });
    rerender({ items: [tx('x'), tx('y')], key: '2026-10' });
    expect(result.current.size).toBe(0);
  });
});
