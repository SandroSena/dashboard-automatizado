import type { DashboardLayout, WidgetSize } from '@repo/shared';

/**
 * Painel editável (Fase 5, abordagem A, ADR 0022): uma **lista ordenada** de blocos; cada um
 * com `visible` e uma largura (`sm` = 1/3, `md` = 2/3, `lg` = linha inteira — no casal só
 * Metade/Inteira). A grade de 12 colunas lê a lista de cima para baixo e enche as linhas; o
 * último bloco de cada linha se estica para fechá-la (nunca há buraco). Funções puras e
 * testadas: nada de servidor aqui.
 */

export interface LayoutItem<Id extends string = string> {
  id: Id;
  visible: boolean;
  size: WidgetSize;
}

/** O que o painel precisa saber de cada bloco para montar e validar o layout. */
export interface BlockMeta<Id extends string = string> {
  id: Id;
  /** Nome curto ("Evolução mensal"). */
  title: string;
  /** Linha de apoio na lista de edição ("Recebido e gasto mês a mês"). */
  description: string;
  /** Larguras permitidas (do contrato) — a primeira que existir em `defaultSize` vale. */
  sizes: readonly WidgetSize[];
  defaultSize: WidgetSize;
  defaultVisible?: boolean;
}

/** Colunas (de 12) por largura em cada faixa de tela. */
export type SizeColumns = Readonly<Partial<Record<WidgetSize, number>>>;

export interface GridColumns {
  /** ≥ 640px. */
  tablet: SizeColumns;
  /** ≥ 1024px. */
  desktop: SizeColumns;
}

/** Pessoal: 3 partes no desktop (P/M/G = 4/8/12), 2 partes no tablet (P = metade). */
export const PERSONAL_COLUMNS: GridColumns = {
  tablet: { sm: 6, md: 12, lg: 12 },
  desktop: { sm: 4, md: 8, lg: 12 },
};

/** Casal: só Metade (6) ou Inteira (12) no desktop; uma coluna abaixo disso (como antes). */
export const HOUSEHOLD_COLUMNS: GridColumns = {
  tablet: { md: 12, lg: 12 },
  desktop: { md: 6, lg: 12 },
};

export const GRID_COLUMNS = 12;

const sizeOrDefault = <Id extends string>(meta: BlockMeta<Id>, size: WidgetSize | undefined) =>
  size && meta.sizes.includes(size) ? size : meta.defaultSize;

/** Layout padrão (o que todo mundo vê antes de mexer), na ordem do catálogo. */
export function defaultLayout<Id extends string>(
  catalog: readonly BlockMeta<Id>[],
): LayoutItem<Id>[] {
  return arrange(
    catalog.map((b) => ({ id: b.id, visible: b.defaultVisible ?? true, size: b.defaultSize })),
  );
}

/**
 * Junta o salvo com o catálogo: ids desconhecidos são ignorados (e repetidos, só o 1º vale),
 * largura fora do permitido volta ao padrão e blocos novos (fora do salvo) entram **no fim,
 * visíveis**. `null` = nunca salvo → padrão.
 */
export function normalizeLayout<Id extends string>(
  saved: DashboardLayout | null | undefined,
  catalog: readonly BlockMeta<Id>[],
): LayoutItem<Id>[] {
  if (!saved) return defaultLayout(catalog);
  const byId = new Map<string, BlockMeta<Id>>(catalog.map((b) => [b.id, b]));
  const seen = new Set<string>();
  const items: LayoutItem<Id>[] = [];
  for (const w of saved.widgets) {
    const meta = byId.get(w.id);
    if (!meta || seen.has(w.id)) continue;
    seen.add(w.id);
    items.push({ id: meta.id, visible: w.visible, size: sizeOrDefault(meta, w.size) });
  }
  for (const meta of catalog) {
    if (!seen.has(meta.id)) items.push({ id: meta.id, visible: true, size: meta.defaultSize });
  }
  return arrange(items);
}

/** Forma canônica: visíveis na ordem do painel, ocultos depois (na ordem em que saíram). */
export function arrange<Id extends string>(items: readonly LayoutItem<Id>[]): LayoutItem<Id>[] {
  return [...items.filter((i) => i.visible), ...items.filter((i) => !i.visible)];
}

export const visibleItems = <Id extends string>(items: readonly LayoutItem<Id>[]) =>
  items.filter((i) => i.visible);

export const hiddenItems = <Id extends string>(items: readonly LayoutItem<Id>[]) =>
  items.filter((i) => !i.visible);

/** Move um bloco visível para a posição `to` (0-based, entre os visíveis). */
export function moveTo<Id extends string>(
  items: readonly LayoutItem<Id>[],
  id: Id,
  to: number,
): LayoutItem<Id>[] {
  const visible = visibleItems(items);
  const from = visible.findIndex((i) => i.id === id);
  if (from < 0) return [...items];
  const target = Math.max(0, Math.min(visible.length - 1, to));
  if (target === from) return [...items];
  const next = [...visible];
  const [item] = next.splice(from, 1);
  if (item) next.splice(target, 0, item);
  return [...next, ...hiddenItems(items)];
}

/** Sobe (−1) ou desce (+1) um bloco visível. */
export const moveBy = <Id extends string>(
  items: readonly LayoutItem<Id>[],
  id: Id,
  delta: number,
): LayoutItem<Id>[] => moveTo(items, id, positionOf(items, id) + delta);

/** Posição (0-based) entre os visíveis; −1 se oculto/inexistente. */
export const positionOf = <Id extends string>(items: readonly LayoutItem<Id>[], id: Id): number =>
  visibleItems(items).findIndex((i) => i.id === id);

/** Oculta: o bloco vai para a gaveta (vira o último dos ocultos). */
export function hide<Id extends string>(
  items: readonly LayoutItem<Id>[],
  id: Id,
): LayoutItem<Id>[] {
  const item = items.find((i) => i.id === id);
  if (!item?.visible) return [...items];
  return [
    ...visibleItems(items).filter((i) => i.id !== id),
    ...hiddenItems(items),
    { ...item, visible: false },
  ];
}

/** "Mostrar" devolve o bloco para o **fim** do painel. */
export function show<Id extends string>(
  items: readonly LayoutItem<Id>[],
  id: Id,
): LayoutItem<Id>[] {
  const item = items.find((i) => i.id === id);
  if (!item || item.visible) return [...items];
  return [
    ...visibleItems(items),
    { ...item, visible: true },
    ...hiddenItems(items).filter((i) => i.id !== id),
  ];
}

export function setSize<Id extends string>(
  items: readonly LayoutItem<Id>[],
  id: Id,
  size: WidgetSize,
): LayoutItem<Id>[] {
  return items.map((i) => (i.id === id ? { ...i, size } : i));
}

/** Igualdade do que é salvo (ordem dos visíveis, quem está oculto e larguras). */
export function sameLayout<Id extends string>(
  a: readonly LayoutItem<Id>[],
  b: readonly LayoutItem<Id>[],
): boolean {
  const va = visibleItems(a);
  const vb = visibleItems(b);
  if (va.length !== vb.length) return false;
  if (va.some((x, i) => x.id !== vb[i]?.id)) return false;
  const sizes = new Map(b.map((i) => [i.id, i.size]));
  return a.every((i) => sizes.get(i.id) === i.size);
}

/** Corpo do `PUT /api/dashboard/layout`. */
export function toDashboardLayout(items: readonly LayoutItem[]): DashboardLayout {
  return {
    version: 1,
    widgets: arrange(items).map((i) => ({ id: i.id, visible: i.visible, size: i.size })),
  };
}

// ─── Resumo das mudanças (confirmação ao descartar) ─────────────────────────────────────

export interface LayoutChanges {
  moved: number;
  hidden: number;
  shown: number;
  resized: number;
}

export function diffLayout<Id extends string>(
  before: readonly LayoutItem<Id>[],
  after: readonly LayoutItem<Id>[],
): LayoutChanges {
  const prev = new Map(before.map((i) => [i.id, i]));
  const keptBefore = visibleItems(before).filter((i) =>
    after.some((x) => x.id === i.id && x.visible),
  );
  const keptAfter = visibleItems(after).filter((i) => prev.get(i.id)?.visible === true);
  let moved = 0;
  keptAfter.forEach((i, index) => {
    if (keptBefore[index]?.id !== i.id) moved += 1;
  });
  let hidden = 0;
  let shown = 0;
  let resized = 0;
  for (const i of after) {
    const p = prev.get(i.id);
    if (!p) continue;
    if (p.visible && !i.visible) hidden += 1;
    if (!p.visible && i.visible) shown += 1;
    if (p.size !== i.size) resized += 1;
  }
  return { moved, hidden, shown, resized };
}

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

function joinPt(parts: readonly string[]): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1] ?? ''}`;
}

/** "Você mudou a ordem de 2 blocos e ocultou 1." */
export function describeChanges(c: LayoutChanges): string {
  const parts: string[] = [];
  if (c.moved) parts.push(`mudou a ordem de ${plural(c.moved, 'bloco', 'blocos')}`);
  if (c.hidden) parts.push(`ocultou ${String(c.hidden)}`);
  if (c.shown) parts.push(`mostrou ${String(c.shown)}`);
  if (c.resized) parts.push(`mudou a largura de ${String(c.resized)}`);
  return parts.length ? `Você ${joinPt(parts)}.` : 'Você fez mudanças no painel.';
}

// ─── Grade: linhas, esticamento e espaço livre ───────────────────────────────────────────

export interface PlacedItem<Id extends string = string> {
  id: Id;
  /** Colunas pela largura escolhida. */
  cols: number;
  /** Colunas no painel (o último da linha se estica para fechá-la). */
  span: number;
  /** Espaço que sobra depois dele na linha (só no último de cada linha; 0 nos demais). */
  fillAfter: number;
}

/**
 * Enche as linhas na ordem: se um bloco não cabe no que sobrou, desce; o último bloco de cada
 * linha estica até o fim (`span`) — no modo edição o que sobra aparece tracejado (`fillAfter`).
 */
export function packRows<Id extends string>(
  items: readonly { id: Id; size: WidgetSize }[],
  columns: SizeColumns,
  total = GRID_COLUMNS,
): PlacedItem<Id>[] {
  const placed: PlacedItem<Id>[] = [];
  let used = 0;
  let rowStart = 0;
  const closeRow = () => {
    const last = placed[placed.length - 1];
    if (last && placed.length > rowStart) {
      const free = total - used;
      last.span = last.cols + free;
      last.fillAfter = free;
    }
  };
  for (const item of items) {
    const cols = Math.min(total, columns[item.size] ?? total);
    if (used + cols > total) {
      closeRow();
      used = 0;
      rowStart = placed.length;
    }
    placed.push({ id: item.id, cols, span: cols, fillAfter: 0 });
    used += cols;
  }
  closeRow();
  return placed;
}

/** Largura que o conteúdo do bloco deve assumir, pela quantidade de colunas que ocupa. */
export function sizeForSpan(span: number): WidgetSize {
  if (span >= GRID_COLUMNS) return 'lg';
  if (span > GRID_COLUMNS / 3) return 'md';
  return 'sm';
}
