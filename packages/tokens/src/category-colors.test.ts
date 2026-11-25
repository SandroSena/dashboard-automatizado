import { describe, expect, it } from 'vitest';
import {
  CATEGORY_MIN_CONTRAST,
  CATEGORY_PALETTE_SIZE,
  CATEGORY_SIMILAR_DELTA_E,
  categoryColorNames,
  categoryColorWarnings,
  categoryColorWarningText,
  categoryMinContrast,
  customCategoryColorCss,
  deriveCategoryColor,
  resolveCategoryColor,
  type CategoryPaletteIndex,
} from './category-colors.js';
import { hexToOklch, minPairDeltaE, resolveOklch, toHex } from './color.js';
import { categorical } from './tokens/primitives.js';
import { themes } from './index.js';

const indexes = Array.from(
  { length: CATEGORY_PALETTE_SIZE },
  (_, i) => (i + 1) as CategoryPaletteIndex,
);

describe('hexToOklch', () => {
  it('ida e volta preserva o hex', () => {
    for (const hex of ['#376296', '#ffde0b', '#000000', '#ffffff', '#808080', '#ab2776']) {
      expect(toHex(hexToOklch(hex))).toBe(hex);
    }
  });

  it('aceita #rgb e rejeita texto inválido', () => {
    expect(toHex(hexToOklch('#fff'))).toBe('#ffffff');
    expect(() => hexToOklch('azul')).toThrow();
  });
});

describe('paleta de categorias', () => {
  it('um nome por cor, sem repetir', () => {
    expect(categoryColorNames).toHaveLength(CATEGORY_PALETTE_SIZE);
    expect(new Set(categoryColorNames).size).toBe(CATEGORY_PALETTE_SIZE);
    expect(categorical.light).toHaveLength(CATEGORY_PALETTE_SIZE);
  });

  it.each(themes)('resolveCategoryColor de uma cor pronta = token chart-N (%s)', (theme) => {
    for (const index of indexes) {
      expect(resolveCategoryColor({ index }, theme)).toEqual(
        resolveOklch(categorical[theme][index - 1] ?? [0, 0, 0]),
      );
    }
  });

  it.each(themes)('limiares do aviso ficam abaixo da pior dupla da paleta (%s)', (theme) => {
    for (const vision of ['normal', 'deuteranopia', 'protanopia'] as const) {
      expect(minPairDeltaE(categorical[theme], vision)).toBeGreaterThan(
        CATEGORY_SIMILAR_DELTA_E[vision],
      );
    }
  });
});

describe.each(themes)('deriveCategoryColor — tema %s', (theme) => {
  it('qualquer cor livre fica ≥ 3:1 em todas as superfícies e mantém a matiz', () => {
    for (let hue = 0; hue < 360; hue += 15) {
      for (const l of [0.15, 0.5, 0.95]) {
        const start = resolveOklch([l, 0.12, hue]);
        const { color } = deriveCategoryColor(start, theme);
        expect(categoryMinContrast(color, theme)).toBeGreaterThanOrEqual(CATEGORY_MIN_CONTRAST);
        if (color[1] > 0.02) expect(color[2]).toBe(start[2]);
      }
    }
  });

  it('preto, branco e cinzas também funcionam', () => {
    for (const hex of ['#000000', '#ffffff', '#777777', '#fffbe0']) {
      const { color } = deriveCategoryColor(hex, theme);
      expect(categoryMinContrast(color, theme)).toBeGreaterThanOrEqual(CATEGORY_MIN_CONTRAST);
    }
  });

  it('cor que já passa não é alterada', () => {
    const ok = theme === 'light' ? '#376296' : '#5ca5ed';
    const d = deriveCategoryColor(ok, theme);
    expect(d.adjusted).toBe(false);
    expect(d.hex).toBe(ok);
  });
});

describe('customCategoryColorCss', () => {
  it('emite light-dark() com as duas versões ajustadas', () => {
    const css = customCategoryColorCss('#fff3a0');
    expect(css).toMatch(/^light-dark\(oklch\(.+\), oklch\(.+\)\)$/);
    expect(css).toContain(deriveCategoryColor('#fff3a0', 'light').css);
    expect(css).toContain(deriveCategoryColor('#fff3a0', 'dark').css);
  });
});

describe('categoryColorWarnings', () => {
  const others = [
    { name: 'Moradia', ref: { index: 1 as const } },
    { name: 'Mercado', ref: { index: 2 as const } },
  ];

  it('amarelo-claro no tema claro: avisa que o tom foi escurecido', () => {
    const w = categoryColorWarnings('#fff3a0', others);
    expect(w).toContainEqual({ kind: 'adjusted', theme: 'light' });
    expect(categoryColorWarningText({ kind: 'adjusted', theme: 'light' })).toMatch(/tema claro/);
  });

  it('quase igual a Moradia: avisa com o nome da categoria', () => {
    const w = categoryColorWarnings('#386397', others);
    expect(w).toContainEqual(expect.objectContaining({ kind: 'similar', name: 'Moradia' }));
    const similar = w.find((x) => x.kind === 'similar');
    expect(similar && categoryColorWarningText(similar)).toMatch(/Moradia/);
  });

  it('cinza: avisa que parece "Sem cor"', () => {
    expect(categoryColorWarnings('#6b6b6b', others)).toContainEqual({ kind: 'grayish' });
  });

  it('cor boa e diferente: nenhum aviso', () => {
    expect(categoryColorWarnings('#c25891', others)).toEqual([]);
  });
});
