import { semanticColor, toHex } from '@repo/tokens';
import type { ThemePreference } from '@/stores/ui-store';

/**
 * Cor da barra do navegador/status no celular (`<meta name="theme-color">`) = `--color-bg` de
 * cada tema (design system; o `index.html` traz uma por `prefers-color-scheme`).
 */
export const THEME_COLOR = {
  light: toHex(semanticColor('bg', 'light')),
  dark: toHex(semanticColor('bg', 'dark')),
} as const;

/**
 * Faz o `theme-color` seguir o tema **escolhido no app** (auditoria M2): com Claro/Escuro fixos,
 * as duas metas (claro e escuro do sistema) recebem a cor do tema aplicado; no automático, cada
 * uma volta à sua. O script anti-flash (`theme-boot.ts`) repete a mesma regra antes do 1º paint.
 */
export function applyThemeColor(
  doc: Document,
  preference: ThemePreference,
  resolved: 'light' | 'dark',
): void {
  for (const meta of doc.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const own = (meta.getAttribute('media') ?? '').includes('dark') ? 'dark' : 'light';
    const color = THEME_COLOR[preference === 'system' ? own : resolved];
    if (meta.content !== color) meta.content = color;
  }
}
