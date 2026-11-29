import { act, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { sessionKeys } from '@/lib/session';
import {
  findRequest,
  LAURA_ID,
  meCouple,
  meSolo,
  problem,
  SANDRO_ID,
  server,
  session,
} from '@/test/api-mocks';
import { seedFake } from '@/test/fake-api';
import { setMedia } from '@/test/match-media';
import { currentHref, renderApp } from '@/test/render-app';
import { COUPLE_DISABLED_REASON } from './app-shell';

const DESKTOP = '(min-width: 64rem)';

describe('Guarda das telas logadas', () => {
  it('sem sessão, redireciona para /entrar preservando o destino', async () => {
    const { history, screen } = renderApp('/?escopo=casal');
    expect(await screen.findByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
    expect(currentHref(history)).toBe('/entrar?redirect=%2F%3Fescopo%3Dcasal');
  });

  it('falha de rede ao conferir a sessão mostra erro com "Tentar de novo"', async () => {
    let calls = 0;
    server.use(
      http.get('*/api/me', () => {
        calls += 1;
        return calls <= 3 ? HttpResponse.error() : HttpResponse.json(meSolo);
      }),
    );
    const { user, screen } = renderApp('/');
    const retry = await screen.findByRole(
      'button',
      { name: 'Tentar de novo' },
      { timeout: 10_000 },
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível falar com o servidor');
    await user.click(retry);
    expect(await screen.findByRole('heading', { level: 1, name: /, Sandro$/ })).toBeInTheDocument();
  }, 15_000);

  it('sessão que expira numa tela logada volta para /entrar', async () => {
    session.user = meSolo;
    const { history, screen, queryClient } = renderApp('/preferencias');
    await screen.findByRole('heading', { level: 1, name: 'Preferências' });
    session.user = null;
    await queryClient.refetchQueries({ queryKey: sessionKeys.me });
    await waitFor(() => {
      expect(history.location.pathname).toBe('/entrar');
    });
  });
});

describe('Shell autenticado', () => {
  it('cabeçalho usa nome, e-mail e iniciais de /api/me', async () => {
    setMedia(DESKTOP, true);
    session.user = { ...meSolo, displayName: 'Ana Maria Souza', email: 'ana@exemplo.com' };
    const { user, screen } = renderApp('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: /, Ana Maria Souza$/ }),
    ).toBeVisible();
    const trigger = screen.getByRole('button', { name: 'Conta de Ana Maria Souza' });
    expect(trigger).toHaveTextContent('AS');
    await user.click(trigger);
    const menu = await screen.findByRole('menu', { name: 'Conta de Ana Maria Souza' });
    expect(menu).toHaveTextContent('ana@exemplo.com');
  });

  it('Sair chama sign-out, limpa o cache e vai para /entrar', async () => {
    setMedia(DESKTOP, true);
    session.user = meSolo;
    const { user, screen, history, queryClient } = renderApp('/');
    await user.click(await screen.findByRole('button', { name: 'Conta de Sandro' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Sair' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
    expect(findRequest('POST', '/api/auth/sign-out')).toBeDefined();
    expect(history.location.pathname).toBe('/entrar');
    expect(history.location.search).toBe('');
    await waitFor(() => {
      expect(queryClient.getQueryData(sessionKeys.me)).toBeUndefined();
    });
  });

  it('se o sign-out falhar, avisa e continua logado', async () => {
    setMedia(DESKTOP, true);
    session.user = meSolo;
    server.use(http.post('*/api/auth/sign-out', () => problem(500, 'internal', 'Falhou.')));
    const { user, screen, history } = renderApp('/');
    await user.click(await screen.findByRole('button', { name: 'Conta de Sandro' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Sair' }));
    expect(await screen.findByText('Não foi possível sair')).toBeInTheDocument();
    expect(history.location.pathname).toBe('/');
  });

  it('sem casal, a aba Casal fica indisponível com a dica', async () => {
    setMedia(DESKTOP, true);
    session.user = meSolo;
    const { user, screen, history } = renderApp('/');
    const couple = await screen.findByRole('tab', { name: 'Casal' });
    expect(couple).toHaveAttribute('aria-disabled', 'true');
    expect(couple).toHaveAccessibleDescription(COUPLE_DISABLED_REASON);
    await user.click(couple);
    expect(history.location.search).toBe('');
    expect(screen.getByRole('tab', { name: 'Pessoal' })).toHaveAttribute('aria-selected', 'true');
  });

  it('?escopo=casal sem casal volta para pessoal', async () => {
    session.user = meSolo;
    const { screen, history } = renderApp('/?escopo=casal');
    await screen.findByRole('heading', { level: 1, name: /, Sandro$/ });
    expect(currentHref(history)).toBe('/');
  });

  it('com casal, Pessoal/Casal fica na URL e troca a manchete', async () => {
    setMedia(DESKTOP, true);
    session.user = meCouple;
    const { user, screen, history } = renderApp('/');
    await user.click(await screen.findByRole('tab', { name: 'Casal' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Espaço do casal' })).toBeVisible();
    expect(currentHref(history)).toBe('/?escopo=casal');

    // O escopo acompanha a navegação (Preferências) e volta junto.
    await user.click(screen.getByRole('button', { name: 'Conta de Sandro' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Todas as preferências' }));
    await screen.findByRole('heading', { level: 1, name: 'Preferências' });
    expect(currentHref(history)).toBe('/preferencias?escopo=casal');

    await user.click(screen.getByRole('tab', { name: 'Pessoal' }));
    await waitFor(() => {
      expect(currentHref(history)).toBe('/preferencias');
    });
  });

  it('visão geral sem lançamentos: cada bloco vazio convida a lançar', async () => {
    seedFake({ empty: true, sandroId: SANDRO_ID, lauraId: LAURA_ID });
    session.user = meSolo;
    const { screen, user } = renderApp('/');
    const block = await screen.findByRole('figure', { name: 'Para onde foi o dinheiro' });
    expect(await within(block).findByRole('heading', { name: /Nenhum gasto em/ })).toBeVisible();
    expect(
      within(block).getByText(
        'Assim que houver lançamentos, você vai ver seus gastos por categoria neste espaço.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: /, Sandro$/ }).parentElement,
    ).toHaveTextContent('Seu mês em números vai aparecer aqui.');
    await user.click(within(block).getByRole('button', { name: 'Lançar o primeiro gasto' }));
    expect(await screen.findByRole('dialog', { name: 'Lançar' })).toBeVisible();
  });

  it('mobile: abas Pessoal/Casal vêm logo depois da saudação', async () => {
    session.user = meCouple;
    const { screen } = renderApp('/');
    const heading = await screen.findByRole('heading', { level: 1, name: /, Sandro$/ });
    const tablist = screen.getByRole('tablist', { name: 'Escopo' });
    expect(
      heading.compareDocumentPosition(tablist) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('mobile: a folha Menu fecha ao navegar por um link (auditoria A1)', async () => {
    session.user = meSolo;
    const { screen, user, history } = renderApp('/');
    await screen.findByRole('heading', { level: 1, name: /, Sandro$/ });
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    const sheet = await screen.findByRole('dialog', { name: 'Menu' });
    await user.click(within(sheet).getByRole('link', { name: 'Lançamentos' }));
    await waitFor(() => {
      expect(history.location.pathname).toBe('/lancamentos');
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
    });
  });

  it('mobile: folhas sem alça fecham pelo X de 40px (auditoria M3)', async () => {
    session.user = meSolo;
    const { screen, user } = renderApp('/');
    await screen.findByRole('heading', { level: 1, name: /, Sandro$/ });
    const trigger = screen.getByRole('button', { name: 'Menu' });
    await user.click(trigger);
    const sheet = await screen.findByRole('dialog', { name: 'Menu' });
    const close = within(sheet).getByRole('button', { name: 'Fechar' });
    expect(close).toHaveClass('size-(--size-control-lg)');
    // Folha só de links: o Radix não foca link ao abrir, então o foco vai para o X.
    expect(close).toHaveFocus();
    await user.click(close);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
    });
    expect(trigger).toHaveFocus();
  });

  it('cabeçalho: preso no topo, fio só depois de rolar e indicador sob o item ativo', async () => {
    setMedia(DESKTOP, true);
    session.user = meCouple;
    const { screen } = renderApp('/lancamentos');
    await screen.findByRole('heading', { level: 1, name: 'Lançamentos' });
    const banner = screen.getByRole('banner');
    expect(banner).toHaveClass('sticky', 'border-transparent');
    const nav = screen.getByRole('navigation', { name: 'Principal' });
    expect(within(nav).getByRole('link', { name: 'Lançamentos' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByTestId('nav-indicator')).toHaveAttribute('data-slide-indicator');
    Object.defineProperty(window, 'scrollY', { value: 120, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    expect(banner).toHaveClass('border-border');
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    expect(banner).toHaveClass('border-transparent');
  });

  it('computador estreito (< 1280px): a busca vira lupa; ela e "/" abrem o campo na hora', async () => {
    setMedia(DESKTOP, true);
    session.user = meCouple;
    const { screen, user } = renderApp('/');
    await screen.findByRole('heading', { level: 1, name: /, Sandro$/ });
    expect(screen.queryByRole('combobox', { name: /Buscar/ })).not.toBeInTheDocument();
    const lupa = screen.getByRole('button', { name: 'Buscar lançamentos' });
    await user.keyboard('/');
    expect(await screen.findByRole('combobox', { name: /Buscar/ })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(lupa).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Buscar lançamentos' }));
    expect(await screen.findByRole('combobox', { name: /Buscar/ })).toHaveFocus();
  });

  it('Lançar do cabeçalho abre o formulário (Dialog no desktop)', async () => {
    setMedia(DESKTOP, true);
    session.user = meSolo;
    const { user, screen } = renderApp('/');
    await user.click(await screen.findByRole('button', { name: 'Lançar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Lançar' });
    expect(within(dialog).getByRole('textbox', { name: 'Descrição' })).toBeVisible();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Lançar' })).not.toBeInTheDocument();
    });
  });
});

describe('Preferências', () => {
  it('troca tema e cor de destaque (store de UI)', async () => {
    session.user = meSolo;
    const { user, screen } = renderApp('/preferencias');
    await user.click(await screen.findByRole('radio', { name: /Escuro/ }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    await user.click(screen.getByRole('radio', { name: 'Musgo' }));
    expect(screen.getByRole('radio', { name: 'Musgo' })).toBeChecked();
    expect(screen.getByText('sandro@exemplo.com')).toBeInTheDocument();
  });
});
