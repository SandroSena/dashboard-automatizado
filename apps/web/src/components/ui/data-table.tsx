import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { customCategoryColorCss } from '@repo/tokens';
import { useMemo, useState, type ComponentProps, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type SortDirection = 'asc' | 'desc';

export interface DataTableColumn<Row> {
  id: string;
  header: string;
  cell: (row: Row) => ReactNode;
  /** Valores numéricos/monetários: alinhados à direita. */
  align?: 'left' | 'right';
  /** Habilita ordenação acessível por esta coluna. */
  sortValue?: (row: Row) => string | number | bigint;
  /** Papel na lista do mobile: `primary` (título), `secondary` (linha de apoio), `value` (à direita). */
  mobile?: 'primary' | 'secondary' | 'value' | 'hidden';
  /** Classe extra para a coluna (largura etc.). */
  className?: string;
  /** Na tabela, só exibe a coluna a partir deste breakpoint (ex.: "Pagamento" só em `wide`). */
  visibleFrom?: 'desktop' | 'wide';
  /** Coluna flexível que trunca o conteúdo em vez de quebrar linha (ex.: descrição). */
  truncate?: boolean;
}

/** Literais para o Tailwind detectar. */
const visibleFromClass = {
  desktop: 'hidden desktop:table-cell',
  wide: 'hidden wide:table-cell',
} as const;

export interface DataTableProps<Row> extends Omit<ComponentProps<'div'>, 'children'> {
  /** Legenda acessível da tabela (pode ser visualmente oculta). */
  caption: string;
  captionHidden?: boolean;
  columns: readonly DataTableColumn<Row>[];
  rows: readonly Row[];
  getRowId: (row: Row) => string;
  initialSort?: { columnId: string; direction: SortDirection };
  /** Mostrar a versão em lista abaixo de 640px (padrão: sim). */
  responsive?: boolean;
  /** Conteúdo quando `rows` está vazio (ex.: `<EmptyState …/>`). */
  empty?: ReactNode;
}

function compare(a: string | number | bigint, b: string | number | bigint): number {
  if (typeof a === 'string' && typeof b === 'string') return a.localeCompare(b, 'pt-BR');
  return a < b ? -1 : a > b ? 1 : 0;
}

const ariaSort = { asc: 'ascending', desc: 'descending' } as const;

/**
 * Tabela compacta: cabeçalho `overline` com fio, linhas 40–44px com fio de 1px, valores à
 * direita. Ordenação por botões no cabeçalho com `aria-sort`. No mobile vira lista.
 */
export function DataTable<Row>({
  caption,
  captionHidden = false,
  columns,
  rows,
  getRowId,
  initialSort,
  responsive = true,
  empty,
  className,
  ...props
}: DataTableProps<Row>) {
  const [sort, setSort] = useState(initialSort);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.id === sort.columnId);
    const getValue = col?.sortValue;
    if (!getValue) return rows;
    const factor = sort.direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => factor * compare(getValue(a), getValue(b)));
  }, [rows, columns, sort]);

  const toggleSort = (columnId: string) => {
    setSort((prev) =>
      prev?.columnId === columnId
        ? { columnId, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
        : { columnId, direction: 'asc' },
    );
  };

  if (rows.length === 0 && empty) return <div className={className}>{empty}</div>;

  const primary = columns.find((c) => c.mobile === 'primary') ?? columns[0];
  const secondary = columns.filter((c) => c.mobile === 'secondary');
  const value = columns.find((c) => c.mobile === 'value');

  return (
    <div className={cn('w-full', className)} {...props}>
      <table
        className={cn('w-full border-collapse text-body', responsive && 'hidden tablet:table')}
      >
        <caption
          className={cn('text-left text-body-sm text-text-subtle', captionHidden && 'sr-only')}
        >
          {caption}
        </caption>
        <thead>
          <tr className="hairline-b">
            {columns.map((col) => {
              const active = sort?.columnId === col.id;
              const right = col.align === 'right';
              return (
                <th
                  key={col.id}
                  scope="col"
                  aria-sort={
                    col.sortValue ? (active ? ariaSort[sort.direction] : 'none') : undefined
                  }
                  className={cn(
                    'h-8 px-2 text-overline font-semibold text-text-subtle uppercase first:pl-0 last:pr-0',
                    right ? 'text-right' : 'text-left',
                    col.visibleFrom && visibleFromClass[col.visibleFrom],
                    col.truncate && 'w-full max-w-0',
                    col.className,
                  )}
                >
                  {col.sortValue ? (
                    <button
                      type="button"
                      onClick={() => {
                        toggleSort(col.id);
                      }}
                      className={cn(
                        'group focus-ring inline-flex items-center gap-1 rounded-sm uppercase hover:text-text',
                        right && 'flex-row-reverse',
                      )}
                    >
                      {col.header}
                      {active ? (
                        sort.direction === 'asc' ? (
                          <ArrowUp aria-hidden="true" className="size-3" />
                        ) : (
                          <ArrowDown aria-hidden="true" className="size-3" />
                        )
                      ) : (
                        <ArrowUpDown
                          aria-hidden="true"
                          className="size-3 opacity-0 transition-fast group-hover:opacity-60 group-focus-visible:opacity-60"
                        />
                      )}
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr
              key={getRowId(row)}
              className="transition-fast hairline-b hover:bg-interaction-hover"
            >
              {columns.map((col) => (
                <td
                  key={col.id}
                  className={cn(
                    'h-11 px-2 py-1.5 align-middle first:pl-0 last:pr-0',
                    col.align === 'right' ? 'text-right tabular-nums' : 'text-left',
                    col.visibleFrom && visibleFromClass[col.visibleFrom],
                    col.truncate && 'w-full max-w-0',
                    col.className,
                  )}
                >
                  {col.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {responsive ? (
        <ul aria-label={caption} className="tablet:hidden">
          {sorted.map((row) => (
            <li
              key={getRowId(row)}
              className="flex items-center justify-between gap-3 py-2.5 hairline-b"
            >
              <div className="min-w-0">
                {primary ? (
                  <div className="truncate text-body text-text">{primary.cell(row)}</div>
                ) : null}
                {secondary.length > 0 ? (
                  <div className="flex flex-wrap gap-x-2 text-body-sm text-text-subtle">
                    {secondary.map((col) => (
                      <span key={col.id}>{col.cell(row)}</span>
                    ))}
                  </div>
                ) : null}
              </div>
              {value ? (
                <div className="shrink-0 text-right tabular-nums">{value.cell(row)}</div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Classes da paleta categórica (literais para o Tailwind detectar). */
export const chartDotClass = {
  1: 'bg-chart-1',
  2: 'bg-chart-2',
  3: 'bg-chart-3',
  4: 'bg-chart-4',
  5: 'bg-chart-5',
  6: 'bg-chart-6',
  7: 'bg-chart-7',
  8: 'bg-chart-8',
  9: 'bg-chart-9',
  10: 'bg-chart-10',
  11: 'bg-chart-11',
  12: 'bg-chart-12',
  13: 'bg-chart-13',
  14: 'bg-chart-14',
  15: 'bg-chart-15',
  16: 'bg-chart-16',
} as const;

export type ChartColorIndex = keyof typeof chartDotClass;

/**
 * Marca de categoria (§16): cor pronta (1–16), cor livre (`{ custom: '#rrggbb' }`), vazada
 * (`chart-other`) ou receita (`positive`).
 */
export type CategoryColor = ChartColorIndex | { custom: string } | 'other' | 'income';

/** Contorno de 1,5 fio para marcas vazadas (categoria que repetiria cor). */
const hollowClass =
  'border-[calc(var(--size-hairline-width)*1.5)] border-chart-other bg-transparent';

/** Cor livre: o valor vem da variável inline `--category-color` (ver `categoryColorStyle`). */
const customClass = 'bg-(--category-color)';

const customCssCache = new Map<string, string | null>();

/**
 * `light-dark(<claro>, <escuro>)` da cor livre, ajustada pelos tokens para ≥ 3:1 nos dois
 * temas. `null` se o hex for inválido (a marca cai para vazada).
 */
export function customColorCss(hex: string): string | null {
  const key = hex.toLowerCase();
  let css = customCssCache.get(key);
  if (css === undefined) {
    try {
      css = customCategoryColorCss(key);
    } catch {
      css = null;
    }
    customCssCache.set(key, css);
  }
  return css;
}

/** Normaliza uma cor livre inválida para vazada. */
const resolved = (color: CategoryColor): CategoryColor =>
  typeof color === 'object' && customColorCss(color.custom) === null ? 'other' : color;

/** Valor de `data-mark` (testes e capturas): `chart-N`, `custom`, `other` ou `income`. */
export function categoryMarkName(color: CategoryColor): string {
  const c = resolved(color);
  if (typeof c === 'number') return `chart-${String(c)}`;
  if (typeof c === 'object') return 'custom';
  return c;
}

/** Estilo inline da marca: só a cor livre precisa (`--category-color`); as demais, nenhum. */
export function categoryColorStyle(color: CategoryColor): CSSProperties | undefined {
  if (typeof color !== 'object') return undefined;
  const css = customColorCss(color.custom);
  return css === null ? undefined : ({ '--category-color': css } as CSSProperties);
}

/** Preenchimento de barra/bolinha de categoria (vazada = só contorno). */
export function categoryBarClass(color: CategoryColor): string {
  const c = resolved(color);
  if (c === 'other') return hollowClass;
  if (c === 'income') return 'bg-positive';
  if (typeof c === 'object') return customClass;
  return chartDotClass[c];
}

/** Bolinha da categoria: cheia na cor pronta ou livre, vazada em `chart-other` ou `positive` (receita). */
export function CategoryDot({ color, className }: { color: CategoryColor; className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-mark={categoryMarkName(color)}
      style={categoryColorStyle(color)}
      className={cn(
        'inline-block size-2 shrink-0 rounded-full',
        categoryBarClass(color),
        className,
      )}
    />
  );
}

/** Bolinha de categoria + nome (nunca só a cor). */
export function CategoryTag({
  name,
  color,
  className,
}: {
  name: string;
  color: CategoryColor;
  className?: string;
}) {
  return (
    <span
      className={cn('inline-flex items-center gap-1.5 text-body-sm text-text-subtle', className)}
    >
      <CategoryDot color={color} />
      {name}
    </span>
  );
}

/** Célula com descrição e categoria empilhadas; a descrição quebra em até 2 linhas abaixo de 1024px e trunca em 1 no desktop (texto completo no `title`). */
export function DescriptionCell({
  description,
  category,
  color,
}: {
  description: string;
  category: string;
  color: CategoryColor;
}) {
  return (
    <span className="flex min-w-0 flex-col leading-tight">
      <span
        className="line-clamp-2 wrap-break-word text-text desktop:line-clamp-1"
        title={description}
      >
        {description}
      </span>
      <CategoryTag name={category} color={color} />
    </span>
  );
}
