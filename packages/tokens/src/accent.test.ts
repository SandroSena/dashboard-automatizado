import { describe, expect, it } from 'vitest';
import {
  accentPresets,
  accentStyleSheet,
  ACCENT_MIN_SURFACE_CONTRAST,
  ACCENT_MIN_TEXT_CONTRAST,
  defaultAccent,
  deriveAccent,
} from './accent.js';
import { contrastRatio, deltaE, resolveOklch } from './color.js';
import { semanticColor, themes, type SemanticColorName } from './index.js';

const backgrounds: SemanticColorName[] = ['bg', 'surface', 'surface-raised', 'surface-overlay'];

describe.each(themes)('deriveAccent — tema %s', (theme) => {
  it.each(accentPresets.map((p) => p.id))('preset %s garante contraste', (id) => {
    const { accent, accentContrast } = deriveAccent(id, theme);
    expect(contrastRatio(accentContrast, accent)).toBeGreaterThanOrEqual(ACCENT_MIN_TEXT_CONTRAST);
    for (const bg of backgrounds) {
      expect(contrastRatio(accent, semanticColor(bg, theme))).toBeGreaterThanOrEqual(
        ACCENT_MIN_SURFACE_CONTRAST,
      );
    }
  });

  it('qualquer matiz (0–345, passo 15) também garante contraste', () => {
    for (let hue = 0; hue < 360; hue += 15) {
      const { accent, accentContrast } = deriveAccent({ hue, chroma: 0.2 }, theme);
      expect(contrastRatio(accentContrast, accent)).toBeGreaterThanOrEqual(
        ACCENT_MIN_TEXT_CONTRAST,
      );
      expect(contrastRatio(accent, semanticColor('surface', theme))).toBeGreaterThanOrEqual(3);
    }
  });

  it('o preset padrão reproduz exatamente o token --color-accent da v2', () => {
    expect(deriveAccent(defaultAccent, theme).accent).toEqual(
      resolveOklch(semanticColor('accent', theme)),
    );
  });

  it('Petróleo se distingue das cores fixas do casal (ΔE ≥ 0,12, inclusive com daltonismo)', () => {
    const { accent } = deriveAccent('petroleo', theme);
    for (const member of ['member-a', 'member-b'] as const) {
      const color = resolveOklch(semanticColor(member, theme));
      for (const vision of ['normal', 'deuteranopia', 'protanopia'] as const) {
        expect(deltaE(accent, color, vision)).toBeGreaterThanOrEqual(0.12);
      }
    }
  });

  it('é pura (mesma entrada → mesma saída)', () => {
    expect(deriveAccent('vinho', theme)).toEqual(deriveAccent('vinho', theme));
  });
});

describe('presets e folha de estilo', () => {
  it('tem os 6 presets do menu da conta, azul-tinta primeiro', () => {
    expect(accentPresets.map((p) => p.label)).toEqual([
      'Azul-tinta',
      'Petróleo',
      'Musgo',
      'Ameixa',
      'Vinho',
      'Grafite',
    ]);
  });

  it('rejeita preset desconhecido', () => {
    // @ts-expect-error id inválido de propósito
    expect(() => deriveAccent('neon', 'light')).toThrow();
  });

  it('gera CSS para claro, escuro e modo automático', () => {
    const css = accentStyleSheet('musgo');
    expect(css).toContain(':root {');
    expect(css).toContain("[data-theme='dark']");
    expect(css).toContain('prefers-color-scheme: dark');
    expect(css.match(/--color-accent:/g)).toHaveLength(3);
  });
});
