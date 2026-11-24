import { waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { meCouple, meSolo, session } from '@/test/api-mocks';
import { renderApp } from '@/test/render-app';

describe('Excluir conta (Preferências)', () => {
  it('em casal ativo: bloqueia e aponta para sair do casal', async () => {
    session.user = meCouple;
    const h = renderApp('/preferencias');
    expect(await h.screen.findByText('Antes, saia do casal')).toBeVisible();
    expect(h.screen.queryByRole('button', { name: 'Excluir minha conta' })).not.toBeInTheDocument();
  });

  it('confirmação forte: só habilita com o e-mail certo e depois vai para /entrar', async () => {
    session.user = meSolo;
    const h = renderApp('/preferencias');
    await h.user.click(await h.screen.findByRole('button', { name: 'Excluir minha conta' }));
    const confirm = await h.screen.findByRole('alertdialog', { name: 'Excluir sua conta?' });
    const action = within(confirm).getByRole('button', { name: 'Excluir conta' });
    expect(action).toBeDisabled();
    await h.user.type(within(confirm).getByLabelText('Seu e-mail'), 'outro@exemplo.com');
    expect(action).toBeDisabled();
    await h.user.clear(within(confirm).getByLabelText('Seu e-mail'));
    await h.user.type(within(confirm).getByLabelText('Seu e-mail'), 'SANDRO@exemplo.com');
    expect(action).toBeEnabled();
    await h.user.click(action);
    await waitFor(() => {
      expect(h.history.location.pathname).toBe('/entrar');
    });
    expect(session.user).toBeNull();
  });

  it('link para os tokens do Claude', async () => {
    session.user = meSolo;
    const h = renderApp('/preferencias');
    await h.user.click(await h.screen.findByRole('link', { name: 'Conexões e tokens do Claude' }));
    expect(await h.screen.findByRole('heading', { level: 1, name: 'Claude' })).toBeVisible();
  });
});
