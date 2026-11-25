import type { ChartColorIndex } from '@/components/ui/data-table';

/** Campos de cor de uma categoria (DTO ou ref embutida em transação/agregação). */
export interface CategoryColorFields {
  colorIndex: number | null;
  customColor: string | null;
}

/**
 * Como uma categoria é marcada num gráfico ou lista (design-system §16, Fase 5 opção C):
 * - cor pronta (`chart-1..16`) — a categoria que tem aquela cor;
 * - `{ custom }` — cor livre ("Personalizada", `#rrggbb`), ajustada por tema na renderização;
 * - `other` — **neutra/vazada** em `chart-other`: categoria "Sem cor" (sem `colorIndex` nem
 *   `customColor`), ou que repetiria uma cor já usada por outra categoria no mesmo gráfico/lista;
 * - `income` — receita: bolinha em `positive` (fora da paleta).
 */
export type CategoryMark = ChartColorIndex | { custom: string } | 'other' | 'income';

export interface MarkableCategory extends CategoryColorFields {
  id: string;
  kind?: 'expense' | 'income';
  /**
   * Chave estável das categorias padrão: a mesma categoria padrão no pessoal e no casal (ids
   * diferentes) é a mesma categoria para o olho e mantém a mesma cor na mesma lista.
   */
  systemKey?: string | null;
}

/** `colorIndex` válido da paleta (1–16)? `null` ou fora da faixa = sem cor pronta. */
export const isPaletteColor = (index: number | null | undefined): index is ChartColorIndex =>
  typeof index === 'number' && Number.isInteger(index) && index >= 1 && index <= 16;

/** `#rrggbb` válido? (a cor livre vem da API já validada; aqui só por defesa). */
export const isCustomColor = (hex: string | null | undefined): hex is string =>
  typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex);

/** Só os campos de cor (para montar `MarkableCategory` a partir de um DTO). */
export const colorFields = (c: CategoryColorFields): CategoryColorFields => ({
  colorIndex: c.colorIndex,
  customColor: c.customColor,
});

/** Cor própria da categoria, sem olhar as outras: pronta, livre ou neutra. */
export function ownMark(c: CategoryColorFields): CategoryMark {
  if (isPaletteColor(c.colorIndex)) return c.colorIndex;
  if (isCustomColor(c.customColor)) return { custom: c.customColor.toLowerCase() };
  return 'other';
}

/** Chave da cor para a regra de repetição (a mesma cor livre também conta como repetida). */
const colorKey = (mark: CategoryMark): string | null =>
  typeof mark === 'number' ? `i${String(mark)}` : typeof mark === 'object' ? mark.custom : null;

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
  const usedBy = new Map<string, string>();
  for (const c of items) {
    if (marks.has(c.id)) continue;
    if (incomeAsPositive && c.kind === 'income') {
      marks.set(c.id, 'income');
      continue;
    }
    const own = ownMark(c);
    const key = colorKey(own);
    if (key === null) {
      marks.set(c.id, 'other');
      continue;
    }
    const identity = c.systemKey ?? c.id;
    const owner = usedBy.get(key);
    if (owner !== undefined && owner !== identity) {
      marks.set(c.id, 'other');
      continue;
    }
    usedBy.set(key, identity);
    marks.set(c.id, own);
  }
  return marks;
}

/** Atalho: marca de uma categoria no mapa (padrão: neutra). */
export const markOf = (marks: Map<string, CategoryMark>, id: string): CategoryMark =>
  marks.get(id) ?? 'other';
