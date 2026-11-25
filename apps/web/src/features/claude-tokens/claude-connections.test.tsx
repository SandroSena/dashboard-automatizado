import { waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { meSolo, session } from '@/test/api-mocks';
import { fake } from '@/test/fake-api';
import { renderApp } from '@/test/render-app';

describe('Conexões do Claude', () => {
  it('lista a conexão com escopos e desconecta na hora (com confirmação)', async () => {
    session.user = meSolo;
    const h = renderApp('/preferencias/claude');
    const region = await h.screen.findByRole('region', { name: 'Conexões do Claude' });
    expect(await within(region).findByText('Consultar e lançar')).toBeVisible();
    expect(region).toHaveTextContent('claude.ai');
    await h.user.click(
      within(region).getByRole('button', { name: 'Desconectar Claude (claude.ai)' }),
    );
    const confirm = await h.screen.findByRole('alertdialog', { name: 'Desconectar Claude?' });
    await h.user.click(within(confirm).getByRole('button', { name: 'Desconectar' }));
    expect(await within(region).findByText(/Nenhuma conexão ainda/)).toBeVisible();
    await waitFor(() => {
      expect(fake.connections).toHaveLength(0);
    });
  });

  it('sem conexões: instruções com a URL do conector e o comando do Claude Code', async () => {
    fake.connections = [];
    session.user = meSolo;
    const h = renderApp('/preferencias/claude');
    const region = await h.screen.findByRole('region', { name: 'Conexões do Claude' });
    expect(await within(region).findByRole('textbox', { name: 'URL do conector' })).toHaveValue(
      `${window.location.origin}/mcp`,
    );
    expect(within(region).getByRole('textbox', { name: 'No Claude Code' })).toHaveValue(
      `claude mcp add --transport http financas ${window.location.origin}/mcp`,
    );
    expect(region).toHaveTextContent('Personalizar → Conectores');
    expect(region).toHaveTextContent('Usar a identidade publicada do Claude');
  });
});
