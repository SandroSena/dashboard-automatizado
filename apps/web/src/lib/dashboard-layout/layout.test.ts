import { describe, expect, it } from 'vitest';
import {
  defaultLayout,
  describeChanges,
  diffLayout,
  hide,
  moveBy,
  moveTo,
  normalizeLayout,
  packRows,
  PERSONAL_COLUMNS,
  HOUSEHOLD_COLUMNS,
  sameLayout,
  setSize,
  show,
  sizeForSpan,
  toDashboardLayout,
  visibleItems,
  type BlockMeta,
} from './layout';

type Id = 'a' | 'b' | 'c' | 'd';
const catalog: BlockMeta<Id>[] = [
  { id: 'a', title: 'A', description: '', sizes: ['lg'], defaultSize: 'lg' },
  { id: 'b', title: 'B', description: '', sizes: ['sm', 'md', 'lg'], defaultSize: 'md' },
  { id: 'c', title: 'C', description: '', sizes: ['sm', 'md', 'lg'], defaultSize: 'sm' },
  { id: 'd', title: 'D', description: '', sizes: ['sm', 'md'], defaultSize: 'sm' },
];
const ids = (items: readonly { id: string }[]) => items.map((i) => i.id);

describe('normalizeLayout', () => {
  it('sem layout salvo usa o padrão do catálogo', () => {
    expect(normalizeLayout(null, catalog)).toEqual(defaultLayout(catalog));
  });

  it('ignora ids desconhecidos e repetidos; faltantes entram no fim, visíveis', () => {
    const items = normalizeLayout(
      {
        version: 1,
        widgets: [
          { id: 'c', visible: true, size: 'lg' },
          { id: 'zzz', visible: true },
          { id: 'c', visible: false },
          { id: 'a', visible: false },
        ],
      },
      catalog,
    );
    expect(items).toEqual([
      { id: 'c', visible: true, size: 'lg' },
      { id: 'b', visible: true, size: 'md' },
      { id: 'd', visible: true, size: 'sm' },
      { id: 'a', visible: false, size: 'lg' },
    ]);
  });

  it('largura fora do permitido (ou ausente) volta ao padrão do bloco', () => {
    const items = normalizeLayout(
      {
        version: 1,
        widgets: [
          { id: 'a', visible: true, size: 'sm' },
          { id: 'd', visible: true, size: 'lg' },
          { id: 'b', visible: true },
        ],
      },
      catalog,
    );
    expect(items.find((i) => i.id === 'a')?.size).toBe('lg');
    expect(items.find((i) => i.id === 'd')?.size).toBe('sm');
    expect(items.find((i) => i.id === 'b')?.size).toBe('md');
  });
});

describe('operações do rascunho', () => {
  const base = defaultLayout(catalog);

  it('sobe/desce e move entre os visíveis (limites não saem da lista)', () => {
    expect(ids(moveBy(base, 'c', -1))).toEqual(['a', 'c', 'b', 'd']);
    expect(ids(moveBy(base, 'a', -1))).toEqual(['a', 'b', 'c', 'd']);
    expect(ids(moveTo(base, 'a', 99))).toEqual(['b', 'c', 'd', 'a']);
  });

  it('ocultar vai para a gaveta; mostrar devolve ao fim do painel', () => {
    const hidden = hide(base, 'b');
    expect(ids(visibleItems(hidden))).toEqual(['a', 'c', 'd']);
    expect(hidden.at(-1)).toEqual({ id: 'b', visible: false, size: 'md' });
    expect(ids(visibleItems(show(hidden, 'b')))).toEqual(['a', 'c', 'd', 'b']);
  });

  it('compara e descreve as mudanças', () => {
    const next = setSize(hide(moveBy(base, 'd', -1), 'a'), 'b', 'lg');
    expect(sameLayout(base, base)).toBe(true);
    expect(sameLayout(base, next)).toBe(false);
    expect(diffLayout(base, next)).toEqual({ moved: 2, hidden: 1, shown: 0, resized: 1 });
    expect(describeChanges(diffLayout(base, next))).toBe(
      'Você mudou a ordem de 2 blocos, ocultou 1 e mudou a largura de 1.',
    );
    expect(describeChanges({ moved: 0, hidden: 1, shown: 0, resized: 0 })).toBe('Você ocultou 1.');
  });

  it('o corpo do PUT leva visíveis primeiro, com largura', () => {
    expect(toDashboardLayout(hide(base, 'a'))).toEqual({
      version: 1,
      widgets: [
        { id: 'b', visible: true, size: 'md' },
        { id: 'c', visible: true, size: 'sm' },
        { id: 'd', visible: true, size: 'sm' },
        { id: 'a', visible: false, size: 'lg' },
      ],
    });
  });
});

describe('packRows (fila de 12 colunas)', () => {
  it('padrão pessoal: G · M+P · P+P+P · P esticado até o fim', () => {
    const placed = packRows(
      [
        { id: 'summary', size: 'lg' },
        { id: 'evolution', size: 'md' },
        { id: 'categories', size: 'sm' },
        { id: 'cash', size: 'sm' },
        { id: 'top', size: 'sm' },
        { id: 'budget', size: 'sm' },
        { id: 'installments', size: 'sm' },
      ],
      PERSONAL_COLUMNS.desktop,
    );
    expect(placed.map((p) => p.span)).toEqual([12, 8, 4, 4, 4, 4, 12]);
    expect(placed.at(-1)?.fillAfter).toBe(8);
    expect(placed.slice(0, -1).every((p) => p.fillAfter === 0)).toBe(true);
  });

  it('bloco que não cabe desce e o último da linha estica (sem buraco)', () => {
    const placed = packRows(
      [
        { id: 'p', size: 'sm' },
        { id: 'g', size: 'lg' },
      ],
      PERSONAL_COLUMNS.desktop,
    );
    expect(placed).toEqual([
      { id: 'p', cols: 4, span: 12, fillAfter: 8 },
      { id: 'g', cols: 12, span: 12, fillAfter: 0 },
    ]);
  });

  it('tablet: Pequeno é metade; casal: Metade/Inteira', () => {
    expect(
      packRows(
        [
          { id: 'x', size: 'sm' },
          { id: 'y', size: 'md' },
        ],
        PERSONAL_COLUMNS.tablet,
      ).map((p) => p.span),
    ).toEqual([12, 12]);
    expect(
      packRows(
        [
          { id: 'x', size: 'md' },
          { id: 'y', size: 'md' },
          { id: 'z', size: 'md' },
        ],
        HOUSEHOLD_COLUMNS.desktop,
      ).map((p) => p.span),
    ).toEqual([6, 6, 12]);
  });

  it('o conteúdo segue a largura real', () => {
    expect([4, 6, 8, 12].map(sizeForSpan)).toEqual(['sm', 'md', 'md', 'lg']);
  });
});
