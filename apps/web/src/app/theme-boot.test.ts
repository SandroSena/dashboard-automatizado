import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UI_STORE_KEY } from '@/stores/ui-store';
import { setMedia } from '@/test/match-media';
import { ACCENT_CSS_KEY, ACCENT_STYLE_ID } from './providers/theme-provider';
import { bootTheme, bootThemeInlineScript } from './theme-boot';

const html = () => document.documentElement;
const saveUi = (theme: string) => {
  localStorage.setItem(
    UI_STORE_KEY,
    JSON.stringify({ state: { theme, accent: 'vinho' }, version: 1 }),
  );
};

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
