import { describe, expect, it } from 'vitest';
import { accentPresets, deriveAccent } from './accent.js';
import { contrastRatio, deltaE, minPairDeltaE, resolveOklch, type Oklch } from './color.js';
import { categorical } from './tokens/primitives.js';
import { semanticColor, sequentialMix, themes, type SemanticColorName } from './index.js';

const TEXT = 4.5; // WCAG 1.4.3 — texto
const GRAPHIC = 3; // WCAG 1.4.11 — elementos gráficos e foco

/** Pares da página 2 da v2 (opcao-1-tinta-e-papel-v2.pdf, PDF de opções fora do repositório) + complementos. */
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
  ['chart-other', 'surface', GRAPHIC],
  ['border-input', 'bg', GRAPHIC],
  ['border-input', 'surface', GRAPHIC],
  ['border-input', 'surface-raised', GRAPHIC],
  ['border-input', 'surface-overlay', GRAPHIC],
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

  it('todas as cores categóricas ≥ 3:1 contra fundo, superfície, elevado e janela', () => {
    const levels: SemanticColorName[] = ['bg', 'surface', 'surface-raised', 'surface-overlay'];
    for (const c of categorical[theme]) {
      for (const level of levels) {
        expect(contrastRatio(c, semanticColor(level, theme))).toBeGreaterThanOrEqual(GRAPHIC);
      }
    }
  });
});

/** Bancos (design-system-v0 §22): marca reconhecível, mas legível e longe das cores com significado. */
describe.each(themes)('cores dos bancos — tema %s', (theme) => {
  const banks = ['bank-bradesco', 'bank-itau', 'bank-nubank', 'bank-other'] as const;
  const visions = ['normal', 'deuteranopia', 'protanopia'] as const;

  it('cada banco ≥ 3:1 contra fundo, superfície, elevado e janela', () => {
    const levels: SemanticColorName[] = ['bg', 'surface', 'surface-raised', 'surface-overlay'];
    for (const bank of banks)
      for (const level of levels)
        expect(
          contrastRatio(semanticColor(bank, theme), semanticColor(level, theme)),
        ).toBeGreaterThanOrEqual(GRAPHIC);
  });

  it.each(visions)('bancos distinguíveis entre si (%s)', (vision) => {
    const colors = banks.map((b) => semanticColor(b, theme));
    expect(minPairDeltaE(colors, vision)).toBeGreaterThanOrEqual(vision === 'normal' ? 0.12 : 0.06);
  });

  it.each(visions)('Bradesco longe do vermelho de despesa (%s)', (vision) => {
    expect(
      deltaE(semanticColor('bank-bradesco', theme), semanticColor('negative', theme), vision),
    ).toBeGreaterThanOrEqual(vision === 'normal' ? 0.08 : 0.045);
  });

  it.each(visions)(
    'Itaú × atenção e Nubank × Lazer acima do limite de "parecidas" (%s)',
    (vision) => {
      const min = vision === 'normal' ? 0.06 : 0.04;
      expect(
        deltaE(semanticColor('bank-itau', theme), semanticColor('warning', theme), vision),
      ).toBeGreaterThanOrEqual(min);
      expect(
        deltaE(semanticColor('bank-nubank', theme), categorical[theme][5], vision),
      ).toBeGreaterThanOrEqual(min);
    },
  );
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
  /** As 8 principais (núcleo): continuam com os limites originais. */
  const core = palette.slice(0, 8);

  it('tem 16 cores', () => {
    expect(palette).toHaveLength(16);
  });

  it('8 principais: ΔE OKLab mínimo entre pares ≥ 0,12 (visão típica)', () => {
    expect(minPairDeltaE(core, 'normal')).toBeGreaterThanOrEqual(0.12);
  });

  it.each(['deuteranopia', 'protanopia'] as const)(
    '8 principais: ΔE mínimo ≥ 0,08 com %s simulada',
    (vision) => {
      expect(minPairDeltaE(core, vision)).toBeGreaterThanOrEqual(0.08);
    },
  );

  it('16 cores: ΔE mínimo ≥ 0,08 (visão típica)', () => {
    expect(minPairDeltaE(palette, 'normal')).toBeGreaterThanOrEqual(0.08);
  });

  it.each(['deuteranopia', 'protanopia'] as const)(
    '16 cores: ΔE mínimo ≥ 0,05 com %s simulada',
    (vision) => {
      expect(minPairDeltaE(palette, vision)).toBeGreaterThanOrEqual(0.05);
    },
  );

  it.each(['normal', 'deuteranopia', 'protanopia'] as const)(
    'membros A × B distinguíveis (%s)',
    (vision) => {
      expect(
        deltaE(semanticColor('member-a', theme), semanticColor('member-b', theme), vision),
      ).toBeGreaterThanOrEqual(0.12);
    },
  );
});

/** Aproxima `color-mix(in oklch, a p%, b)` (interpolação linear de L, C e H). */
function mixOklch(a: Oklch, b: Oklch, p: number): Oklch {
  let dh = a[2] - b[2];
  if (dh > 180) dh -= 360;
  if (dh < -180) dh += 360;
  return [a[0] * p + b[0] * (1 - p), a[1] * p + b[1] * (1 - p), b[2] + dh * p];
}

describe('accent-subtle (seleção, <mark> da busca)', () => {
  const cases = [
    { theme: 'light' as const, base: 'surface' as const, p: 0.14 },
    { theme: 'dark' as const, base: 'surface-overlay' as const, p: 0.3 },
  ];
  it.each(cases)(
    'tema $theme: texto legível e destaque visível sobre o overlay',
    ({ theme, base, p }) => {
      const subtle = mixOklch(semanticColor('accent', theme), semanticColor(base, theme), p);
      expect(contrastRatio(semanticColor('text', theme), subtle)).toBeGreaterThanOrEqual(TEXT);
      expect(deltaE(subtle, semanticColor('surface-overlay', theme))).toBeGreaterThanOrEqual(0.04);
    },
  );
});

/** Aproxima `color-mix(in oklab, a p%, b)`: mistura linear em L, a, b (sem girar a matiz). */
function mixOklab(x: Oklch, y: Oklch, p: number): Oklch {
  const lab = ([l, c, h]: Oklch) =>
    [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)] as const;
  const [l1, a1, b1] = lab(x);
  const [l2, a2, b2] = lab(y);
  const l = l1 * p + l2 * (1 - p);
  const a = a1 * p + a2 * (1 - p);
  const b = b1 * p + b2 * (1 - p);
  const h = (Math.atan2(b, a) * 180) / Math.PI;
  return [l, Math.hypot(a, b), h < 0 ? h + 360 : h];
}

describe('escala sequencial --color-seq-1..4 (Fase 7, "Dias do mês")', () => {
  /** Destaques possíveis: os presets e uma volta completa de matizes (a pessoa escolhe). */
  const accents = [
    ...accentPresets.map((p) => p.id),
    ...Array.from({ length: 36 }, (_, i) => i * 10),
  ];

  it.each(themes)('tema %s: número legível em cada faixa, para qualquer destaque', (theme) => {
    for (const input of accents) {
      const { accent, accentContrast } = deriveAccent(input, theme);
      const seq = sequentialMix[theme].map((m) =>
        resolveOklch(mixOklab(accent, semanticColor(m.with, theme), m.accent)),
      );
      seq.forEach((band, i) => {
        // Texto de cada faixa (claro: normal em 1–2; escuro: normal em 1–3; o resto sobre destaque).
        const fg =
          sequentialMix[theme][i]?.text === 'text' ? semanticColor('text', theme) : accentContrast;
        expect(contrastRatio(fg, band)).toBeGreaterThanOrEqual(TEXT);
      });
      // Faixas vizinhas (e "sem gasto" × 1ª) distinguíveis entre si.
      // No escuro a célula "sem gasto" usa `surface-raised` (nada mais escuro que o fundo).
      const empty = semanticColor(theme === 'dark' ? 'surface-raised' : 'surface-sunken', theme);
      const steps = [empty, ...seq];
      for (let i = 1; i < steps.length; i++) {
        expect(deltaE(steps[i - 1] as Oklch, steps[i] as Oklch)).toBeGreaterThanOrEqual(0.05);
      }
    }
  });
});
