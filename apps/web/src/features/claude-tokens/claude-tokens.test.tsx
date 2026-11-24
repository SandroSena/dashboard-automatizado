import { waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { meSolo, session } from '@/test/api-mocks';
import { fake } from '@/test/fake-api';
import { renderApp } from '@/test/render-app';

describe('Tokens do Claude', () => {
  it('cria token só leitura: mostrado uma vez, com copiar e comando do Claude Code', async () => {
    session.user = meSolo;
    const h = renderApp('/preferencias/claude');
    await h.screen.findByRole('heading', { level: 1, name: 'Claude' });
    const name = h.screen.getByRole('textbox', { name: 'Nome' });
    await h.user.clear(name);
    await h.user.type(name, 'Notebook');
    await h.user.click(h.screen.getByRole('radio', { name: /Só consultar/ }));
    await h.user.click(h.screen.getByRole('button', { name: 'Criar token' }));

    const dialog = await h.screen.findByRole('dialog', { name: 'Token criado' });
    expect(within(dialog).getByRole('textbox', { name: 'Token “Notebook”' })).toHaveValue(
      'fin_pat_zz99yy88_segredo-de-teste-0123456789',
    );
    expect(
      within(dialog).getByRole<HTMLInputElement>('textbox', { name: 'Comando para o Claude Code' })
        .value,
    ).toMatch(
      /^claude mcp add --transport http financas http:\/\/.+\/mcp --header "Authorization: Bearer fin_pat_/,
    );
    expect(fake.tokens.at(-1)).toMatchObject({ name: 'Notebook', scopes: ['read'] });
    expect(within(dialog).getAllByRole('button', { name: 'Copiar' })).toHaveLength(2);

    await h.user.click(within(dialog).getByRole('button', { name: 'Já copiei' }));
    await waitFor(() => {
      expect(
        h.screen.queryByText('fin_pat_zz99yy88_segredo-de-teste-0123456789'),
      ).not.toBeInTheDocument();
    });
    // Na lista só aparece o prefixo, nunca o segredo.
    expect(await h.screen.findAllByText('fin_pat_zz99yy88…')).not.toHaveLength(0);
  });

  it('revoga com confirmação (otimista)', async () => {
    session.user = meSolo;
    const h = renderApp('/preferencias/claude');
    await h.user.click(await h.screen.findByRole('button', { name: 'Revogar Claude Code' }));
    const confirm = await h.screen.findByRole('alertdialog');
    await h.user.click(within(confirm).getByRole('button', { name: 'Revogar token' }));
    expect(
      await h.screen.findByText('Nenhum token ativo. Crie um ao lado para conectar o Claude.'),
    ).toBeVisible();
    await waitFor(() => {
      expect(fake.tokens[0]?.revokedAt).not.toBeNull();
    });
  });
});
