import { accentPresets, accentStyleSheet, deriveAccent, type AccentPresetId } from '@repo/tokens';
import { createContext, useContext, useLayoutEffect, useMemo, type ReactNode } from 'react';
import { usePrefersDark } from '@/hooks/use-media-query';
import { useUiStore, type ThemePreference } from '@/stores/ui-store';
import { applyThemeColor } from '../theme-color';

export type ResolvedTheme = 'light' | 'dark';

export interface ThemeContextValue {
  /** Escolha do usuário (inclui `system`). */
  theme: ThemePreference;
  /** Tema efetivamente aplicado no `<html data-theme>`. */
  resolvedTheme: ResolvedTheme;
  accent: AccentPresetId;
  setTheme: (theme: ThemePreference) => void;
  setAccent: (accent: AccentPresetId) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const ACCENT_STYLE_ID = 'accent';

/**
 * Variáveis `--swatch-<preset>` (cor de cada preset no tema atual) para as bolinhas do
 * seletor de destaque — derivadas pelo próprio `deriveAccent`, nada literal.
 */
export function swatchStyleSheet(): string {
  const block = (theme: 'light' | 'dark') =>
    accentPresets
      .map((p) => `--swatch-${p.id}: ${deriveAccent(p.id, theme).cssVars['--color-accent']};`)
      .join(' ');
  return `:root { ${block('light')} }\n[data-theme='dark'] { ${block('dark')} }`;
}

/** Chave do CSS de destaque pronto, lido pelo script anti-flash do `index.html`. */
export const ACCENT_CSS_KEY = 'financas:accent-css';

/**
 * CSS completo do destaque (claro, escuro e automático) + swatches, com especificidade
 * reforçada (`:root:root`, `:root:root[data-theme='dark']`) para vencer o CSS base **qualquer que
 * seja a ordem** no `<head>` — o script anti-flash insere o `<style>` antes do CSS do bundle.
 */
export function buildAccentCss(accent: AccentPresetId): string {
  const harden = (css: string) =>
    css
      .replaceAll("[data-theme='dark'] {", ":root:root[data-theme='dark'] {")
      .replace(/^:root \{/gm, ':root:root {');
  return harden(`${accentStyleSheet(accent)}\n${swatchStyleSheet()}`);
}

/**
 * Reaproveita o `<style id="accent">` (criado pelo script do `index.html`, se houver), atualiza
 * o conteúdo e grava o CSS no localStorage para o próximo carregamento (sem flash).
 */
export function applyAccent(doc: Document, accent: AccentPresetId): void {
  const css = buildAccentCss(accent);
  let el = doc.getElementById(ACCENT_STYLE_ID);
  if (!(el instanceof HTMLStyleElement)) {
    el = doc.createElement('style');
    el.id = ACCENT_STYLE_ID;
    doc.head.appendChild(el);
  }
  if (el.textContent !== css) el.textContent = css;
  try {
    localStorage.setItem(ACCENT_CSS_KEY, css);
  } catch {
    // storage indisponível: só perde o anti-flash no próximo carregamento
  }
}

export interface ThemeProviderProps {
  children: ReactNode;
}

/**
 * Aplica o tema e a cor de destaque guardados no store de UI (persistido):
 * - `<html data-theme="light|dark">` com o tema **resolvido** (o `system` acompanha
 *   `prefers-color-scheme` ao vivo) e `data-theme-preference` com a escolha;
 * - `<meta name="theme-color">` acompanhando o tema escolhido (`applyThemeColor`);
 * - `<style id="accent">` com os tokens gerados por `deriveAccent` (claro e escuro).
 * Motion: `prefers-reduced-motion` já é tratado nos tokens e no globals.css (ADR 0026).
 */
export function ThemeProvider({ children }: ThemeProviderProps) {
  const theme = useUiStore((s) => s.theme);
  const accent = useUiStore((s) => s.accent);
  const setTheme = useUiStore((s) => s.setTheme);
  const setAccent = useUiStore((s) => s.setAccent);
  const prefersDark = usePrefersDark();

  const resolvedTheme: ResolvedTheme =
    theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme;

  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme);
    document.documentElement.setAttribute('data-theme-preference', theme);
    applyThemeColor(document, theme, resolvedTheme);
  }, [resolvedTheme, theme]);

  useLayoutEffect(() => {
    applyAccent(document, accent);
  }, [accent]);

  const value = useMemo<ThemeContextValue>(
    () => ({ theme, resolvedTheme, accent, setTheme, setAccent }),
    [theme, resolvedTheme, accent, setTheme, setAccent],
  );

  return <ThemeContext value={value}>{children}</ThemeContext>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme precisa estar dentro de <ThemeProvider>');
  return ctx;
}
