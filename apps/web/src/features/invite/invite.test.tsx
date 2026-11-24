import { waitFor } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  EXPIRED_TOKEN,
  INVITE_TOKEN,
  findRequest,
  meSolo,
  problem,
  server,
  session,
} from '@/test/api-mocks';
import { currentHref, renderApp } from '@/test/render-app';

describe('/convite', () => {
  it('lê o token do fragmento e mostra quem convidou e o casal (token só no corpo)', async () => {
    const { screen } = renderApp(`/convite#${INVITE_TOKEN}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Laura convidou você' }),
    ).toBeVisible();
    expect(screen.getByText('Casa')).toBeInTheDocument();
    const preview = findRequest('POST', '/api/invites/preview');
    expect(preview?.body).toEqual({ token: INVITE_TOKEN });
  });

  it('logado: "Entrar no casal" aceita e abre o espaço do casal', async () => {
    session.user = meSolo;
    const { user, screen, history } = renderApp(`/convite#${INVITE_TOKEN}`);
    await user.click(await screen.findByRole('button', { name: 'Entrar no casal' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Espaço do casal' })).toBeVisible();
    expect(currentHref(history)).toBe('/?escopo=casal');
    expect(findRequest('POST', '/api/invites/accept')?.body).toEqual({ token: INVITE_TOKEN });
  });

  it('logado com a conta errada: "Não é você?" sai e volta ao login guardando o convite', async () => {
    session.user = meSolo;
    const { user, screen, history } = renderApp(`/convite#${INVITE_TOKEN}`);
    await user.click(
      await screen.findByRole('button', { name: 'Não é você? Entrar com outra conta' }),
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
    expect(findRequest('POST', '/api/auth/sign-out')).toBeDefined();
    expect(currentHref(history)).toBe('/entrar?redirect=%2Fconvite');
    expect(sessionStorage.getItem('financas:convite')).toBe(INVITE_TOKEN);
    expect(history.location.href).not.toContain(INVITE_TOKEN);
  });

  it('logado: erro ao aceitar aparece no alerta, com foco', async () => {
    session.user = meSolo;
    server.use(
      http.post('*/api/invites/accept', () =>
        problem(409, 'conflict', 'Você já faz parte de um casal.'),
      ),
    );
    const { user, screen } = renderApp(`/convite#${INVITE_TOKEN}`);
    await user.click(await screen.findByRole('button', { name: 'Entrar no casal' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Você já faz parte de um casal.');
    await waitFor(() => {
      expect(alert).toHaveFocus();
    });
  });

  it('sem login: "Criar conta" leva o token no fragmento e o cadastro entra no casal', async () => {
    const { user, screen, history } = renderApp(`/convite#${INVITE_TOKEN}`);
    await user.click(await screen.findByRole('button', { name: 'Criar conta' }));
    await screen.findByRole('heading', { level: 1, name: 'Criar conta' });
    expect(history.location.pathname).toBe('/criar-conta');
    expect(history.location.search).toBe('');
    expect(history.location.hash.replace(/^#/, '')).toBe(`convite=${INVITE_TOKEN}`);

    await user.type(screen.getByLabelText('Como podemos te chamar?'), 'Ana');
    await user.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), 'uma frase bem longa');
    await user.click(screen.getByRole('button', { name: 'Criar conta' }));
    await waitFor(() => {
      expect(currentHref(history)).toBe('/?escopo=casal');
    });
    expect(findRequest('POST', '/api/auth/sign-up/email')?.body).toMatchObject({
      inviteToken: INVITE_TOKEN,
    });
  });

  it('sem login: "Já tenho conta" entra e volta ao convite sem o token na URL', async () => {
    const { user, screen, history } = renderApp(`/convite#${INVITE_TOKEN}`);
    await user.click(await screen.findByRole('button', { name: 'Já tenho conta' }));
    await screen.findByRole('heading', { level: 1, name: 'Entrar' });
    expect(currentHref(history)).toBe('/entrar?redirect=%2Fconvite');

    await user.type(screen.getByLabelText('E-mail'), 'sandro@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), 'senha-dev-financas');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('button', { name: 'Entrar no casal' })).toBeVisible();
    expect(history.location.pathname).toBe('/convite');
  });

  it('convite expirado explica e não oferece aceitar', async () => {
    const { screen } = renderApp(`/convite#${EXPIRED_TOKEN}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Este convite expirou' }),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Entrar no casal' })).not.toBeInTheDocument();
  });

  it('token desconhecido → "Convite não encontrado"', async () => {
    const { screen } = renderApp('/convite#token-que-nao-existe-123');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Convite não encontrado' }),
    ).toBeVisible();
  });

  it('link sem token nem chama a API', async () => {
    const { screen } = renderApp('/convite');
    await screen.findByRole('heading', { level: 1, name: 'Convite não encontrado' });
    expect(findRequest('POST', '/api/invites/preview')).toBeUndefined();
  });

  it('rate limit da prévia vira aviso', async () => {
    server.use(
      http.post('*/api/invites/preview', () =>
        problem(429, 'too_many_requests', 'Calma.', { headers: { 'retry-after': '60' } }),
      ),
    );
    const { screen } = renderApp(`/convite#${INVITE_TOKEN}`);
    expect(await screen.findByText('Muitas tentativas')).toBeVisible();
    expect(screen.getByText(/Tente de novo em 1 minuto\./)).toBeInTheDocument();
  });
});
