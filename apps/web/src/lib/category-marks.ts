import type { CategoryColorIndex } from '@repo/shared';
import type { ChartColorIndex } from '@/components/ui/data-table';

/**
 * Como uma categoria é marcada num gráfico ou lista (design-system §16, Fase 5 opção 3):
 * - cor da paleta (`chart-1..8`) — a categoria que tem aquela cor;
 * - `other` — **neutra/vazada** em `chart-other`: categoria "Sem cor" (`colorIndex: null`), ou
 *   que repetiria uma cor já usada por outra categoria no mesmo gráfico/lista;
 * - `income` — receita: bolinha em `positive` (fora da paleta).
 */
export type CategoryMark = ChartColorIndex | 'other' | 'income';

export interface MarkableCategory {
  id: string;
  /** `null` = "Sem cor" (neutra). */
  colorIndex: CategoryColorIndex;
  kind?: 'expense' | 'income';
  /**
   * Chave estável das categorias padrão: a mesma categoria padrão no pessoal e no casal (ids
   * diferentes) é a mesma categoria para o olho e mantém a mesma cor na mesma lista.
   */
  systemKey?: string | null;
}

/** `colorIndex` válido da paleta (1–8)? `null` ou fora da faixa = neutra. */
export const isPaletteColor = (index: CategoryColorIndex): index is ChartColorIndex =>
  index !== null && Number.isInteger(index) && index >= 1 && index <= 8;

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
  /** Cor → quem a usa (chave padrão ou id). */
  const usedBy = new Map<number, string>();
  for (const c of items) {
    if (marks.has(c.id)) continue;
    if (incomeAsPositive && c.kind === 'income') {
      marks.set(c.id, 'income');
      continue;
    }
    if (!isPaletteColor(c.colorIndex)) {
      marks.set(c.id, 'other');
      continue;
    }
    const identity = c.systemKey ?? c.id;
    const owner = usedBy.get(c.colorIndex);
    if (owner !== undefined && owner !== identity) {
      marks.set(c.id, 'other');
      continue;
    }
    usedBy.set(c.colorIndex, identity);
    marks.set(c.id, c.colorIndex);
  }
  return marks;
}

/** Atalho: marca de uma categoria no mapa (padrão: neutra). */
export const markOf = (marks: Map<string, CategoryMark>, id: string): CategoryMark =>
  marks.get(id) ?? 'other';

/** Marca de uma categoria isolada (fora de gráfico/lista com outras): cor própria ou neutra. */
export const ownMark = (c: { colorIndex: CategoryColorIndex }): CategoryMark =>
  isPaletteColor(c.colorIndex) ? c.colorIndex : 'other';
