import type { ChartColorIndex } from '@/components/ui/data-table';

/**
 * Como uma categoria é marcada num gráfico ou lista (design-system §16):
 * - cor da paleta (`chart-1..8`) — a primeira categoria a usar aquela cor;
 * - `other` — **vazada** em `chart-other` quando a cor já foi usada por outra categoria no mesmo
 *   gráfico/lista (ou não há cor válida): duas categorias nunca dividem a cor;
 * - `income` — receita: bolinha em `positive` (fora da paleta).
 */
export type CategoryMark = ChartColorIndex | 'other' | 'income';

export interface MarkableCategory {
  id: string;
  colorIndex: number;
  kind?: 'expense' | 'income';
}

/**
 * Marca as categorias **na ordem em que aparecem** (maior valor primeiro nos gráficos; ordem da
 * lista nas listas). A mesma categoria repetida mantém a mesma marca.
 */
export function categoryMarks(
  items: readonly MarkableCategory[],
  options: { incomeAsPositive?: boolean } = {},
): Map<string, CategoryMark> {
  const { incomeAsPositive = true } = options;
  const marks = new Map<string, CategoryMark>();
  const used = new Set<number>();
  for (const c of items) {
    if (marks.has(c.id)) continue;
    if (incomeAsPositive && c.kind === 'income') {
      marks.set(c.id, 'income');
      continue;
    }
    const valid = Number.isInteger(c.colorIndex) && c.colorIndex >= 1 && c.colorIndex <= 8;
    if (!valid || used.has(c.colorIndex)) {
      marks.set(c.id, 'other');
      continue;
    }
    used.add(c.colorIndex);
    marks.set(c.id, c.colorIndex as ChartColorIndex);
  }
  return marks;
}

/** Atalho: marca de uma categoria no mapa (padrão: vazada). */
export const markOf = (marks: Map<string, CategoryMark>, id: string): CategoryMark =>
  marks.get(id) ?? 'other';
