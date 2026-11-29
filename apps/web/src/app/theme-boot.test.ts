import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UI_STORE_KEY } from '@/stores/ui-store';
import { setMedia } from '@/test/match-media';
import { ACCENT_CSS_KEY, ACCENT_STYLE_ID } from './providers/theme-provider';
import { bootTheme, bootThemeInlineScript } from './theme-boot';
import { applyThemeColor, THEME_COLOR } from './theme-color';

const html = () => document.documentElement;
const saveUi = (theme: string) => {
  localStorage.setItem(
    UI_STORE_KEY,
    JSON.stringify({ state: { theme, accent: 'vinho' }, version: 1 }),
  );
};

/** As duas metas do `index.html` (claro e escuro do sistema). */
const addThemeColorMetas = () =>
  (['light', 'dark'] as const).map((scheme) => {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.setAttribute('media', `(prefers-color-scheme: ${scheme})`);
    meta.content = THEME_COLOR[scheme];
    document.head.appendChild(meta);
    return meta;
  });

beforeEach(() => {
  html().removeAttribute('data-theme');
  html().removeAttribute('data-theme-preference');
  document.getElementById(ACCENT_STYLE_ID)?.remove();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('bootTheme (script anti-flash do index.html)', () => {
  it('usa as mesmas chaves do store e do ThemeProvider', () => {
    const source = bootTheme.toString();
    for (const key of [UI_STORE_KEY, ACCENT_CSS_KEY, ACCENT_STYLE_ID]) {
      expect(source).toMatch(new RegExp(`['"]${key}['"]`));
    }
  });

  it('repete as cores do theme-color dos tokens (--color-bg)', () => {
    const source = bootTheme.toString();
    expect(source).toMatch(new RegExp(`['"]${THEME_COLOR.light}['"]`));
    expect(source).toMatch(new RegExp(`['"]${THEME_COLOR.dark}['"]`));
  });

  it('com tema fixo, as duas metas theme-color recebem a cor do tema (auditoria M2)', () => {
    const metas = addThemeColorMetas();
    saveUi('dark');
    bootTheme(window);
    expect(metas.map((m) => m.content)).toEqual([THEME_COLOR.dark, THEME_COLOR.dark]);
    metas.forEach((m) => {
      m.remove();
    });
  });

  it('no automático, cada meta theme-color fica com a cor do seu esquema', () => {
    const metas = addThemeColorMetas();
    applyThemeColor(document, 'light', 'light');
    expect(metas.map((m) => m.content)).toEqual([THEME_COLOR.light, THEME_COLOR.light]);
    applyThemeColor(document, 'system', 'dark');
    expect(metas.map((m) => m.content)).toEqual([THEME_COLOR.light, THEME_COLOR.dark]);
    metas.forEach((m) => {
      m.remove();
    });
  });

  it('aplica o tema escuro salvo antes do React montar', () => {
    saveUi('dark');
    bootTheme(window);
    expect(html()).toHaveAttribute('data-theme', 'dark');
    expect(html()).toHaveAttribute('data-theme-preference', 'dark');
  });

  it('resolve o automático pelo prefers-color-scheme', () => {
    saveUi('system');
    setMedia('prefers-color-scheme: dark', true);
    bootTheme(window);
    expect(html()).toHaveAttribute('data-theme', 'dark');
    expect(html()).toHaveAttribute('data-theme-preference', 'system');
  });

  it('cria o <style id="accent"> com o CSS salvo', () => {
    localStorage.setItem(ACCENT_CSS_KEY, ':root:root { --color-accent: red; }');
    bootTheme(window);
    const style = document.getElementById(ACCENT_STYLE_ID);
    expect(style?.tagName).toBe('STYLE');
    expect(style?.textContent).toBe(':root:root { --color-accent: red; }');
  });

  it('sem nada salvo, não mexe no documento', () => {
    bootTheme(window);
    expect(html()).not.toHaveAttribute('data-theme');
    expect(document.getElementById(ACCENT_STYLE_ID)).toBeNull();
  });

  it('ignora JSON inválido e tema desconhecido', () => {
    localStorage.setItem(UI_STORE_KEY, '{quebrado');
    expect(() => {
      bootTheme(window);
    }).not.toThrow();
    saveUi('neon');
    bootTheme(window);
    expect(html()).not.toHaveAttribute('data-theme');
  });

  it('não quebra com o storage bloqueado (modo privado)', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('bloqueado', 'SecurityError');
    });
    expect(() => {
      bootTheme(window);
    }).not.toThrow();
    expect(html()).not.toHaveAttribute('data-theme');
  });

  it('o código inline é autocontido e executável', () => {
    saveUi('light');
    localStorage.setItem(ACCENT_CSS_KEY, ':root:root { --color-accent: blue; }');
    // Executa exatamente o texto injetado no <head> (sem acesso ao escopo do módulo).
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- é o próprio script inline sob teste
    const runInline = new Function(bootThemeInlineScript()) as () => void;
    runInline();
    expect(html()).toHaveAttribute('data-theme', 'light');
    expect(document.getElementById(ACCENT_STYLE_ID)?.textContent).toContain('blue');
  });
});
