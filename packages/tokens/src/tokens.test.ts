import { describe, expect, it } from 'vitest';
import { contrastRatio, deltaE, minPairDeltaE, type Oklch } from './color.js';
import { categorical } from './tokens/primitives.js';
import { semanticColor, themes, type SemanticColorName } from './index.js';

const TEXT = 4.5; // WCAG 1.4.3 — texto
const GRAPHIC = 3; // WCAG 1.4.11 — elementos gráficos e foco

/** Pares da página 2 da v2 (docs/design/opcoes/opcao-1-tinta-e-papel-v2.pdf) + complementos. */
const pairs: [fg: SemanticColorName, bg: SemanticColorName, min: number][] = [
  ['text', 'bg', TEXT],
  ['text', 'surface', TEXT],
  ['text', 'surface-raised', TEXT],
  ['text', 'surface-overlay', TEXT],
  ['text', 'surface-sunken', TEXT],
  ['text-subtle', 'bg', TEXT],
  ['text-subtle', 'surface', TEXT],
  ['text-subtle', 'surface-raised', TEXT],
  ['text-subtle', 'surface-overlay', TEXT],
  ['accent-contrast', 'accent', TEXT],
  ['accent', 'surface', GRAPHIC],
  ['accent', 'bg', GRAPHIC],
  ['positive', 'surface', TEXT],
  ['positive', 'bg', TEXT],
  ['negative', 'surface', TEXT],
  ['negative', 'bg', TEXT],
  ['warning', 'surface', GRAPHIC],
  ['focus', 'bg', GRAPHIC],
  ['focus', 'surface', GRAPHIC],
  ['member-a', 'surface', GRAPHIC],
  ['member-b', 'surface', GRAPHIC],
  ['rule', 'bg', GRAPHIC],
  ['on-member', 'member-a', TEXT],
  ['on-member', 'member-b', TEXT],
  ['on-negative', 'negative', TEXT],
];

describe.each(themes)('contraste AA — tema %s', (theme) => {
  it.each(pairs)('%s sobre %s ≥ %d:1', (fg, bg, min) => {
    expect(
      contrastRatio(semanticColor(fg, theme), semanticColor(bg, theme)),
    ).toBeGreaterThanOrEqual(min);
  });

  it('todas as cores categóricas ≥ 3:1 contra a superfície', () => {
    for (const c of categorical[theme]) {
      expect(contrastRatio(c, semanticColor('surface', theme))).toBeGreaterThanOrEqual(GRAPHIC);
    }
  });
});

describe('elevação por tom no escuro (Carbon)', () => {
  it('cada nível é mais claro que o anterior: bg → surface → raised → overlay', () => {
    const levels: SemanticColorName[] = ['bg', 'surface', 'surface-raised', 'surface-overlay'];
    const l = levels.map((n) => semanticColor(n, 'dark')[0]);
    for (let i = 1; i < l.length; i++) expect(l[i]).toBeGreaterThan(l[i - 1] ?? Infinity);
  });
});

describe.each(themes)('paleta categórica distinguível — tema %s', (theme) => {
  const palette: readonly Oklch[] = categorical[theme];

  it('tem 8 cores', () => {
    expect(palette).toHaveLength(8);
  });

  it('ΔE OKLab mínimo entre pares ≥ 0,12 (visão típica)', () => {
    expect(minPairDeltaE(palette, 'normal')).toBeGreaterThanOrEqual(0.12);
  });

  it.each(['deuteranopia', 'protanopia'] as const)('ΔE mínimo ≥ 0,08 com %s simulada', (vision) => {
    expect(minPairDeltaE(palette, vision)).toBeGreaterThanOrEqual(0.08);
  });

  it.each(['normal', 'deuteranopia', 'protanopia'] as const)(
    'membros A × B distinguíveis (%s)',
    (vision) => {
      expect(
        deltaE(semanticColor('member-a', theme), semanticColor('member-b', theme), vision),
      ).toBeGreaterThanOrEqual(0.12);
    },
  );
});
