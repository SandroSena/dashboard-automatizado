import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UI_STORE_KEY, useUiStore } from '@/stores/ui-store';
import { setMedia } from '@/test/match-media';
import {
  ACCENT_CSS_KEY,
  ACCENT_STYLE_ID,
  buildAccentCss,
  ThemeProvider,
  useTheme,
} from './theme-provider';

function Probe() {
  const { theme, resolvedTheme, setTheme, setAccent } = useTheme();
  return (
    <div>
      <p>
        preferência: {theme} · aplicado: {resolvedTheme}
      </p>
      <button
        type="button"
        onClick={() => {
          setTheme('dark');
        }}
      >
        Escuro
      </button>
      <button
        type="button"
        onClick={() => {
          setTheme('system');
        }}
      >
        Automático
      </button>
      <button
        type="button"
        onClick={() => {
          setAccent('vinho');
        }}
      >
        Vinho
      </button>
    </div>
  );
}

const html = () => document.documentElement;
const accentCss = () => document.getElementById(ACCENT_STYLE_ID)?.textContent ?? '';

beforeEach(() => {
  useUiStore.setState({ theme: 'system', accent: 'azul-tinta' });
  delete html().dataset.theme;
  delete html().dataset.themePreference;
  document.getElementById(ACCENT_STYLE_ID)?.remove();
});

describe('ThemeProvider', () => {
  it('no automático segue prefers-color-scheme e reage à mudança', () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(html()).toHaveAttribute('data-theme', 'light');
    expect(html()).toHaveAttribute('data-theme-preference', 'system');
    act(() => {
      setMedia('prefers-color-scheme: dark', true);
    });
    expect(html()).toHaveAttribute('data-theme', 'dark');
    expect(screen.getByText(/aplicado: dark/)).toBeInTheDocument();
  });

  it('aplica a escolha explícita e persiste no localStorage', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Escuro' }));
    expect(html()).toHaveAttribute('data-theme', 'dark');
    expect(html()).toHaveAttribute('data-theme-preference', 'dark');
    const saved = JSON.parse(localStorage.getItem(UI_STORE_KEY) ?? '{}') as {
      state?: { theme?: string };
    };
    expect(saved.state?.theme).toBe('dark');
  });

  it('o escuro explícito ignora o sistema claro', async () => {
    const user = userEvent.setup();
    setMedia('prefers-color-scheme: dark', false);
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Escuro' }));
    expect(html()).toHaveAttribute('data-theme', 'dark');
  });

  it('injeta os tokens de destaque derivados e troca ao escolher outro preset', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    const before = accentCss();
    expect(before).toContain('--color-accent:');
    expect(before).toContain("[data-theme='dark']");
    expect(before).toContain('--swatch-vinho:');
    // especificidade reforçada: vence o CSS base em qualquer ordem no <head>
    expect(before).toContain(':root:root {');
    expect(before).toContain(":root:root[data-theme='dark'] {");

    await user.click(screen.getByRole('button', { name: 'Vinho' }));
    const after = accentCss();
    expect(after).not.toBe(before);
    expect(useUiStore.getState().accent).toBe('vinho');
  });

  it('grava o CSS do destaque para o script anti-flash e reaproveita o <style> existente', async () => {
    const user = userEvent.setup();
    // simula o <style> criado pelo script inline do index.html
    const boot = document.createElement('style');
    boot.id = ACCENT_STYLE_ID;
    boot.textContent = buildAccentCss('azul-tinta');
    document.head.appendChild(boot);

    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(document.querySelectorAll(`#${ACCENT_STYLE_ID}`)).toHaveLength(1);
    expect(document.getElementById(ACCENT_STYLE_ID)).toBe(boot);
    expect(localStorage.getItem(ACCENT_CSS_KEY)).toBe(buildAccentCss('azul-tinta'));

    await user.click(screen.getByRole('button', { name: 'Vinho' }));
    expect(document.getElementById(ACCENT_STYLE_ID)).toBe(boot);
    expect(boot.textContent).toBe(buildAccentCss('vinho'));
    expect(localStorage.getItem(ACCENT_CSS_KEY)).toBe(buildAccentCss('vinho'));
  });

  it('segue funcionando com o storage bloqueado', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('cheio', 'QuotaExceededError');
    });
    expect(() =>
      render(
        <ThemeProvider>
          <Probe />
        </ThemeProvider>,
      ),
    ).not.toThrow();
    expect(accentCss()).toContain('--color-accent:');
    spy.mockRestore();
  });

  it('ignora valores inválidos vindos do localStorage', async () => {
    localStorage.setItem(
      UI_STORE_KEY,
      JSON.stringify({ state: { theme: 'neon', accent: 'xyz' }, version: 1 }),
    );
    await useUiStore.persist.rehydrate();
    expect(useUiStore.getState().theme).toBe('system');
    expect(useUiStore.getState().accent).toBe('azul-tinta');
  });

  it('exige o provider', () => {
    expect(() => render(<Probe />)).toThrow(/ThemeProvider/);
  });
});
