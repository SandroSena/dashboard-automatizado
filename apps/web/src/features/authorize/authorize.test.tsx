import { waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserNavigation } from '@/lib/api/oauth';
import { meCouple, meSolo, session } from '@/test/api-mocks';
import { fake, OAUTH_LOOPBACK_ID, OAUTH_REQUEST_ID } from '@/test/fake-api';
import { currentHref, renderApp } from '@/test/render-app';

const spyAssign = () => vi.spyOn(browserNavigation, 'assign').mockImplementation(() => undefined);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('/autorizar (consentimento do Claude)', () => {
  it('sem sessão vai para /entrar preservando o pedido e volta depois do login', async () => {
    const h = renderApp(`/autorizar?pedido=${OAUTH_REQUEST_ID}`);
    await h.screen.findByRole('heading', { level: 1, name: 'Entrar' });
    expect(currentHref(h.history)).toBe(
      `/entrar?redirect=${encodeURIComponent(`/autorizar?pedido=${OAUTH_REQUEST_ID}`)}`,
    );
    await h.user.type(h.screen.getByLabelText('E-mail'), 'sandro@exemplo.com');
    await h.user.type(h.screen.getByLabelText('Senha', { exact: true }), 'senha-dev-financas');
    await h.user.click(h.screen.getByRole('button', { name: 'Entrar' }));
    expect(
      await h.screen.findByRole('heading', { level: 1, name: 'Conectar Claude ao Finanças' }),
    ).toBeVisible();
    expect(currentHref(h.history)).toBe(`/autorizar?pedido=${OAUTH_REQUEST_ID}`);
  });

  it('mostra quem pede, destino, conta, permissões em pt-BR e privacidade', async () => {
    session.user = meSolo;
    const h = renderApp(`/autorizar?pedido=${OAUTH_REQUEST_ID}`);
    await h.screen.findByText('Nome informado pelo aplicativo', { exact: false });
    const main = h.screen.getByRole('main');
    expect(main).toHaveTextContent('Claude quer acessar sua conta do Finanças');
    expect(main).toHaveTextContent('A resposta será enviada para claude.ai.');
    expect(main).toHaveTextContent('Entrando como Sandro (sandro@exemplo.com)');
    expect(main).toHaveTextContent('Ver seus lançamentos, categorias, orçamentos e resumos');
    expect(main).toHaveTextContent('Claude vê só o que você vê no painel');
    expect(
      h.screen.getByRole('checkbox', { name: /Permitir também lançar e alterar/ }),
    ).toBeChecked();
    expect(h.screen.queryByText(/programa no seu computador/)).not.toBeInTheDocument();
    expect(main).toHaveTextContent('Permissão escolhida: Consultar e lançar');
    // Sem casal, só a primeira lista ("O que ele poderá fazer").
    expect(h.screen.getByRole('region', { name: 'O que ele poderá fazer' })).toBeInTheDocument();
    expect(
      h.screen.queryByRole('region', { name: 'O que fica protegido' }),
    ).not.toBeInTheDocument();
    expect(main).not.toHaveTextContent('lançamentos pessoais de');
  });

  it('Permitir só leitura envia allowWrite=false e volta ao Claude pela URL da API', async () => {
    const assign = spyAssign();
    session.user = meSolo;
    const h = renderApp(`/autorizar?pedido=${OAUTH_REQUEST_ID}`);
    await h.user.click(
      await h.screen.findByRole('checkbox', { name: /Permitir também lançar e alterar/ }),
    );
    await h.user.click(h.screen.getByRole('button', { name: 'Permitir' }));
    await waitFor(() => {
      expect(assign).toHaveBeenCalledWith('https://claude.ai/api/mcp/auth_callback?code=x&state=y');
    });
    expect(fake.decisions).toEqual([
      { id: OAUTH_REQUEST_ID, body: { accept: true, allowWrite: false } },
    ]);
    expect(await h.screen.findByText('Voltando ao Claude…')).toBeVisible();
  });

  it('Cancelar envia accept=false', async () => {
    const assign = spyAssign();
    session.user = meSolo;
    const h = renderApp(`/autorizar?pedido=${OAUTH_REQUEST_ID}`);
    await h.user.click(await h.screen.findByRole('button', { name: 'Cancelar' }));
    await waitFor(() => {
      expect(assign).toHaveBeenCalledWith(expect.stringContaining('error=access_denied'));
    });
    expect(fake.decisions[0]?.body).toEqual({ accept: false });
  });

  it('com casal: duas listas — o que poderá fazer e o que fica protegido', async () => {
    session.user = meCouple;
    const h = renderApp(`/autorizar?pedido=${OAUTH_REQUEST_ID}`);
    const protectedList = await h.screen.findByRole('region', { name: 'O que fica protegido' });
    expect(within(protectedList).getAllByRole('listitem')).toHaveLength(1);
    expect(within(protectedList).getByRole('listitem')).toHaveTextContent(
      'Os lançamentos pessoais de Laura: só Laura vê',
    );
    // A garantia de privacidade não fica sob o título das permissões.
    const can = h.screen.getByRole('region', { name: 'O que ele poderá fazer' });
    expect(can).not.toHaveTextContent('Laura');
    expect(within(can).getAllByRole('listitem').length).toBeGreaterThan(0);
  });

  it('pedido de programa local: aviso, sem nome e sem link inseguro', async () => {
    session.user = meSolo;
    const h = renderApp(`/autorizar?pedido=${OAUTH_LOOPBACK_ID}`);
    expect(
      await h.screen.findByText(/Este pedido vem de um programa no seu computador/),
    ).toBeVisible();
    expect(h.screen.getByRole('main')).toHaveTextContent('Um aplicativo quer acessar sua conta');
    expect(
      h.screen.getByRole('heading', { level: 1, name: 'Conectar um aplicativo ao Finanças' }),
    ).toBeVisible();
    expect(h.screen.getByRole('main')).toHaveTextContent('Este aplicativo vê só');
    // Cliente não identificado / local: escrita começa desmarcada.
    expect(
      h.screen.getByRole('checkbox', { name: /Permitir também lançar e alterar/ }),
    ).not.toBeChecked();
    expect(within(h.screen.getByRole('main')).queryByRole('link')).not.toBeInTheDocument();
  });

  it('pedido expirado ou inválido explica o que fazer', async () => {
    session.user = meSolo;
    const h = renderApp('/autorizar?pedido=pedido-que-nao-existe-123');
    expect(
      await h.screen.findByRole('heading', { level: 1, name: 'Pedido expirado' }),
    ).toBeVisible();
    expect(h.screen.getByText(/Volte ao Claude e tente conectar de novo/)).toBeVisible();
  });

  it('sem pedido na URL nem chama a API', async () => {
    session.user = meSolo;
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const h = renderApp('/autorizar');
    await h.screen.findByRole('heading', { level: 1, name: 'Pedido expirado' });
    expect(
      fetchSpy.mock.calls.some(([url]) =>
        (url instanceof Request ? url.url : url.toString()).includes('/api/oauth'),
      ),
    ).toBe(false);
  });

  it('rate limit vira aviso', async () => {
    session.user = meSolo;
    fake.failures.set('/api/oauth/requests', 429);
    const h = renderApp(`/autorizar?pedido=${OAUTH_REQUEST_ID}`);
    expect(await h.screen.findByText('Muitas tentativas')).toBeVisible();
  });

  it('decisão sobre pedido já usado mostra a mensagem de expirado', async () => {
    session.user = meSolo;
    const h = renderApp(`/autorizar?pedido=${OAUTH_REQUEST_ID}`);
    await h.screen.findByRole('button', { name: 'Permitir' });
    fake.oauthRequests.clear();
    await h.user.click(h.screen.getByRole('button', { name: 'Permitir' }));
    expect(await h.screen.findByRole('alert')).toHaveTextContent('Este pedido de conexão expirou');
  });

  it('"Não é você? Sair" encerra a sessão e cai no login com o mesmo pedido', async () => {
    session.user = meSolo;
    const h = renderApp(`/autorizar?pedido=${OAUTH_REQUEST_ID}`);
    await h.user.click(await h.screen.findByRole('button', { name: 'Não é você? Sair' }));
    await h.screen.findByRole('heading', { level: 1, name: 'Entrar' });
    expect(currentHref(h.history)).toContain(encodeURIComponent(`pedido=${OAUTH_REQUEST_ID}`));
  });
});
