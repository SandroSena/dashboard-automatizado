import { waitFor } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import { findRequest, meSolo, problem, server, session } from '@/test/api-mocks';
import { renderApp } from '@/test/render-app';

describe('Preferências — Como podemos te chamar?', () => {
  it('salva com PATCH /api/me e o novo nome aparece no cabeçalho', async () => {
    session.user = meSolo;
    const { user, screen } = renderApp('/preferencias');
    const field = await screen.findByLabelText('Como podemos te chamar?');
    expect(field).toHaveValue('Sandro');
    await user.clear(field);
    await user.type(field, 'Sandrinho');
    await user.click(screen.getByRole('button', { name: 'Salvar nome' }));

    expect(await screen.findByRole('button', { name: 'Conta de Sandrinho' })).toBeVisible();
    expect(findRequest('PATCH', '/api/me')?.body).toEqual({ displayName: 'Sandrinho' });
    expect(await screen.findByText('Nome atualizado')).toBeInTheDocument();
  });

  it('nome vazio não vai ao servidor', async () => {
    session.user = meSolo;
    const { user, screen } = renderApp('/preferencias');
    const field = await screen.findByLabelText('Como podemos te chamar?');
    await user.clear(field);
    await user.click(screen.getByRole('button', { name: 'Salvar nome' }));
    await waitFor(() => {
      expect(field).toHaveAccessibleDescription(/Diga como podemos te chamar/);
    });
    expect(findRequest('PATCH', '/api/me')).toBeUndefined();
  });

  it('erro do servidor desfaz a mudança otimista e mostra o erro no campo', async () => {
    session.user = meSolo;
    server.use(
      http.patch('*/api/me', () =>
        problem(422, 'validation_failed', 'Dados inválidos.', {
          errors: [{ path: 'body.displayName', message: 'Nome não permitido.' }],
        }),
      ),
    );
    const { user, screen } = renderApp('/preferencias');
    const field = await screen.findByLabelText('Como podemos te chamar?');
    await user.clear(field);
    await user.type(field, 'Outro');
    await user.click(screen.getByRole('button', { name: 'Salvar nome' }));
    await waitFor(() => {
      expect(field).toHaveAccessibleDescription(/Nome não permitido\./);
    });
    expect(screen.getByRole('button', { name: 'Conta de Sandro' })).toBeInTheDocument();
  });
});
