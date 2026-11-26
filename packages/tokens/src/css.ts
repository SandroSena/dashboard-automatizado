import { formatOklch } from './color.js';
import { categorical, primitives } from './tokens/primitives.js';
import {
  breakpoints,
  elevation,
  fontFamilies,
  layout,
  motion,
  radius,
  reducedMotionDurations,
  sizes,
  space,
  typeScale,
  type TypeStyle,
} from './tokens/scale.js';
import { mixedColors, semanticColors, type Theme } from './tokens/semantic.js';

type Vars = [name: string, value: string][];

const px = (n: number): string => (n === 0 ? '0' : `${String(n)}px`);
const rem = (n: number): string => (n === 0 ? '0' : `${String(n / 16)}rem`);

/** Cores semânticas + categóricas de um tema, no namespace `--color-*` / `--chart-*`. */
export function colorVars(theme: Theme): Vars {
  const vars: Vars = Object.entries(semanticColors).map(([name, ref]) => [
    `--color-${name}`,
    formatOklch(primitives[ref[theme]]),
  ]);
  for (const [name, value] of Object.entries(mixedColors))
    vars.push([`--color-${name}`, value[theme]]);
  categorical[theme].forEach((c, i) =>
    vars.push([`--color-chart-${String(i + 1)}`, formatOklch(c)]),
  );
  return vars;
}

/** Aliases curtos `--chart-N` (nome usado na skill dataviz), apontando para `--color-chart-N`. */
function chartAliases(): Vars {
  return categorical.light.map((_, i) => [
    `--chart-${String(i + 1)}`,
    `var(--color-chart-${String(i + 1)})`,
  ]);
}

function primitiveVars(): Vars {
  return Object.entries(primitives).map(([name, c]) => [`--ref-color-${name}`, formatOklch(c)]);
}

function typeVars(size: 'mobile' | 'desktop', withStatic: boolean): Vars {
  const vars: Vars = [];
  for (const [name, t] of Object.entries(typeScale) as [string, TypeStyle][]) {
    const [fs, lh] = t[size];
    if (t.fluid) {
      vars.push(
        [`--text-${name}`, t.fluid[size]],
        [`--text-${name}--line-height`, t.fluid.lineHeight],
      );
    } else {
      vars.push([`--text-${name}`, rem(fs)], [`--text-${name}--line-height`, rem(lh)]);
    }
    if (withStatic) {
      vars.push([`--text-${name}--font-weight`, String(t.weight)]);
      if (t.tracking) vars.push([`--text-${name}--letter-spacing`, t.tracking]);
    }
  }
  return vars;
}

function fontVars(): Vars {
  return [
    ['--font-display', fontFamilies.display],
    ['--font-sans', fontFamilies.sans],
    ['--font-mono', fontFamilies.mono],
  ];
}

function radiusVars(): Vars {
  return Object.entries(radius).map(([n, v]) => [`--radius-${n}`, px(v)]);
}

function elevationVars(theme: Theme): Vars {
  return Object.entries(elevation).map(([n, v]) => [`--elevation-${n}`, v[theme]]);
}

function staticVars(): Vars {
  const vars: Vars = [];
  for (const [n, v] of Object.entries(space)) vars.push([`--space-${n}`, px(v)]);
  for (const [n, v] of Object.entries(sizes)) vars.push([`--size-${n}`, px(v)]);
  for (const [n, v] of Object.entries(layout)) vars.push([`--layout-${n}`, px(v)]);
  for (const [n, v] of Object.entries(motion.duration))
    vars.push([`--motion-duration-${n}`, `${String(v)}ms`]);
  for (const [n, v] of Object.entries(motion.easing)) vars.push([`--motion-easing-${n}`, v]);
  for (const [n, v] of Object.entries(motion.scale)) vars.push([`--motion-scale-${n}`, String(v)]);
  return vars;
}

const block = (selector: string, vars: Vars, indent = ''): string =>
  `${indent}${selector} {\n${vars.map(([k, v]) => `${indent}  ${k}: ${v};`).join('\n')}\n${indent}}`;

const desktopQuery = `@media (min-width: ${rem(breakpoints.desktop)})`;
const darkSelectorAuto = ":root:not([data-theme='light'])";

function darkBlocks(): string {
  const dark: Vars = [['color-scheme', 'dark'], ...colorVars('dark'), ...elevationVars('dark')];
  return [
    block("[data-theme='dark']", dark),
    `@media (prefers-color-scheme: dark) {\n${block(darkSelectorAuto, dark, '  ')}\n}`,
  ].join('\n\n');
}

function responsiveAndMotion(): string {
  // Menos movimento: só encurta o que passa do fade; tirar translate/scale é no globals.css.
  const reduced: Vars = reducedMotionDurations().map(([n, ms]) => [
    `--motion-duration-${n}`,
    `${String(ms)}ms`,
  ]);
  return [
    `${desktopQuery} {\n${block(':root', [...typeVars('desktop', false), ['--layout-gutter', 'var(--layout-gutter-desktop)']], '  ')}\n}`,
    `@media (prefers-reduced-motion: reduce) {\n${block(':root', reduced, '  ')}\n}`,
  ].join('\n\n');
}

const HEADER = `/* GERADO por packages/tokens/scripts/build.ts — não edite à mão.
 * Fonte: packages/tokens/src/tokens/*.ts · Docs: docs/design/tokens.md */`;

/** CSS puro (sem Tailwind): `:root` claro, `[data-theme='dark']` e modo automático. */
export function generateTokensCss(): string {
  const light: Vars = [
    ['color-scheme', 'light'],
    ...primitiveVars(),
    ...colorVars('light'),
    ...chartAliases(),
    ...fontVars(),
    ...typeVars('mobile', true),
    ...radiusVars(),
    ...elevationVars('light'),
    ...staticVars(),
    ['--layout-gutter', 'var(--layout-gutter-mobile)'],
  ];
  return [HEADER, block(':root', light), darkBlocks(), responsiveAndMotion()].join('\n\n') + '\n';
}

/**
 * Tema para Tailwind v4. Cores, fontes, raios e tipografia entram em `@theme` (geram utilitários
 * como `bg-surface`, `text-text-subtle`, `font-display`, `text-kpi`, `rounded-control`); o tema
 * escuro só sobrescreve as variáveis. As paletas padrão do Tailwind são removidas
 * (`--color-*: initial`) para impedir cor fora do sistema, e as sombras também (só existe
 * `shadow-overlay`), assim como as curvas (`--ease-*: initial`: some o `ease-in` padrão; ficam só
 * `ease-out`, `ease-in-out`, `ease-drawer` e `ease-gentle` do sistema). Escalas padrão de texto e
 * breakpoint são mantidas (shadcn/ui usa).
 */
export function generateTailwindThemeCss(): string {
  const themeVars: Vars = [
    ['--color-*', 'initial'],
    ['--color-transparent', 'transparent'],
    ['--color-current', 'currentColor'],
    ...colorVars('light'),
    ...fontVars(),
    ...typeVars('mobile', true),
    ['--radius-*', 'initial'],
    ...radiusVars(),
    // aliases para os nomes usados pelo shadcn/ui
    ['--radius-xs', px(radius.sm)],
    ['--radius-md', px(radius.control)],
    ['--radius-lg', px(radius.overlay)],
    ['--radius-xl', px(radius.sheet)],
    ['--shadow-*', 'initial'],
    ['--shadow-overlay', 'var(--elevation-shadow-overlay)'],
    ['--shadow-raised', 'var(--elevation-shadow-raised)'],
    ['--ease-*', 'initial'],
    ...Object.entries(motion.easing).map(([n, v]): [string, string] => [`--ease-${n}`, v]),
    ...Object.entries(breakpoints).map(([n, v]): [string, string] => [`--breakpoint-${n}`, rem(v)]),
  ];
  const rootStatic: Vars = [
    ['color-scheme', 'light'],
    ...primitiveVars(),
    ...chartAliases(),
    ...elevationVars('light'),
    ...staticVars(),
    ['--layout-gutter', 'var(--layout-gutter-mobile)'],
  ];
  const variant = `@custom-variant dark (&:where([data-theme='dark'], [data-theme='dark'] *));`;
  return (
    [
      HEADER.replace(
        'não edite à mão.',
        'não edite à mão. Uso: @import "@repo/tokens/tailwind-theme.css";',
      ),
      variant,
      block('@theme', themeVars),
      block(':root', rootStatic),
      darkBlocks(),
      responsiveAndMotion(),
    ].join('\n\n') + '\n'
  );
}
