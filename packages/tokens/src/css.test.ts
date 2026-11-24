import { describe, expect, it } from 'vitest';
import { generateTailwindThemeCss, generateTokensCss } from './css.js';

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
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\)[\s\S]*--motion-duration-fast: 0ms[\s\S]*--motion-duration-pulse: 0ms/,
    );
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
