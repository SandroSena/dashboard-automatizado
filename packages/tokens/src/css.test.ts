import { describe, expect, it } from 'vitest';
import { generateTailwindThemeCss, generateTokensCss } from './css.js';
import { motion } from './tokens/scale.js';

describe('CSS gerado', () => {
  // O snapshot É o arquivo versionado em dist/: se os tokens mudarem sem `pnpm build`, falha.
  it('dist/tokens.css está atualizado', async () => {
    await expect(generateTokensCss()).toMatchFileSnapshot('../dist/tokens.css');
  });

  it('dist/tailwind-theme.css está atualizado', async () => {
    await expect(generateTailwindThemeCss()).toMatchFileSnapshot('../dist/tailwind-theme.css');
  });

  it('tem tema claro, escuro explícito, modo automático e reduced motion', () => {
    const css = generateTokensCss();
    expect(css).toContain(':root {');
    expect(css).toContain("[data-theme='dark'] {");
    expect(css).toMatch(
      /@media \(prefers-color-scheme: dark\) \{\s+:root:not\(\[data-theme='light'\]\)/,
    );
  });

  it('motion: curvas fortes, sem ease-in, saída mais curta que a entrada', () => {
    const css = generateTokensCss();
    expect(css).toContain('--motion-easing-out: cubic-bezier(0.23, 1, 0.32, 1);');
    expect(css).toContain('--motion-easing-in-out: cubic-bezier(0.77, 0, 0.175, 1);');
    expect(css).toContain('--motion-easing-drawer: cubic-bezier(0.32, 0.72, 0, 1);');
    expect(css).not.toContain('cubic-bezier(0.4, 0, 1, 1)');
    for (const [name, ms] of Object.entries(motion.duration)) {
      if (!name.endsWith('-exit')) continue;
      const enter = motion.duration[name.replace(/-exit$/, '') as keyof typeof motion.duration];
      expect(ms, name).toBeLessThan(enter);
    }
    expect(css).toContain('--motion-scale-press: 0.97;');
  });

  it('menos movimento: suaviza (fade até 200ms), não zera', () => {
    const reduced = generateTokensCss().split('@media (prefers-reduced-motion: reduce)')[1] ?? '';
    expect(reduced).not.toBe('');
    expect(reduced).not.toMatch(/: 0m?s;/);
    expect(reduced).toContain('--motion-duration-sheet: 200ms;');
    expect(reduced).toContain('--motion-duration-toast: 200ms;');
    expect(reduced).toContain('--motion-duration-dialog: 200ms;');
    // O que já é curto fica igual; o pulso do Skeleton para no globals.css (`--animate-skeleton: none`).
    expect(reduced).not.toContain('--motion-duration-press');
    expect(reduced).not.toContain('--motion-duration-pulse');
  });

  it('Tailwind: só as curvas do sistema (sem o ease-in padrão)', () => {
    const css = generateTailwindThemeCss();
    expect(css).toContain('--ease-*: initial;');
    expect(css).toContain('--ease-out: cubic-bezier(0.23, 1, 0.32, 1);');
    expect(css).not.toMatch(/--ease-in:/);
  });

  it('escuro não tem sombra de overlay (elevação por tom)', () => {
    const dark = generateTokensCss().split("[data-theme='dark'] {")[1] ?? '';
    expect(dark).toContain('--elevation-shadow-overlay: none;');
  });

  it('Tailwind: remove paletas padrão e expõe só tokens do sistema', () => {
    const css = generateTailwindThemeCss();
    expect(css).toContain('@theme {');
    expect(css).toContain('--color-*: initial;');
    expect(css).toContain('--shadow-*: initial;');
    expect(css).toContain('--color-chart-8:');
    expect(css).toContain('--text-kpi--line-height:');
  });
});
