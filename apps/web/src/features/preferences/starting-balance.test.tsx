import { fireEvent, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import { balanceStatusKeys, balanceStatusQueryOptions } from '@/lib/api/balance-status';
import { addDays, civilDateOf } from '@/lib/format';
import { meSolo, problem, server, session } from '@/test/api-mocks';
import { fake } from '@/test/fake-api';
import { renderApp, type AppHarness } from '@/test/render-app';
import { plain } from '@/test/text';

async function openSection(h: AppHarness) {
  return h.screen.findByRole('region', { name: 'Ponto de partida do saldo' });
}

const setDate = (input: HTMLElement, value: string) => {
  fireEvent.change(input, { target: { value } });
};

describe('Preferências — Ponto de partida do saldo', () => {
  it('fica entre "Painel" e "Claude"', async () => {
    session.user = meSolo;
    const h = renderApp('/preferencias');
    await openSection(h);
    const titles = h.screen.getAllByRole('heading', { level: 2 }).map((el) => el.textContent);
    const at = titles.indexOf('Ponto de partida do saldo');
    expect(titles[at - 1]).toBe('Painel');
    expect(titles[at + 1]).toBe('Claude');
  });

  it('"Estava devendo" + valor positivo: frase de conferência e PUT com o sinal', async () => {
    session.user = meSolo;
    const h = renderApp('/preferencias');
    const section = await openSection(h);
    const confirmation = await within(section).findByTestId('starting-balance-confirmation');
    expect(plain(confirmation.textContent)).toContain('Escolha a data e o valor.');

    setDate(within(section).getByLabelText('Data'), '2026-03-01');
    await h.user.click(within(section).getByRole('radio', { name: 'Estava devendo' }));
    await h.user.type(within(section).getByLabelText('Valor'), '2.300,00');
    expect(plain(confirmation.textContent)).toBe(
      'Em 1º de março de 2026 você devia R$ 2.300,00. O saldo do Status financeiro parte daí e soma tudo o que você lançou depois desse dia.',
    );
    // O botão "Salvar" aponta para a frase (leitor de tela ouve o que vai ser salvo).
    expect(within(section).getByRole('button', { name: 'Salvar' })).toHaveAccessibleDescription(
      /você devia R\$\s2\.300,00/,
    );

    // O status em cache é invalidado depois de salvar.
    await h.queryClient.query(balanceStatusQueryOptions);
    await h.user.click(within(section).getByRole('button', { name: 'Salvar' }));
    expect(await h.screen.findByText('Ponto de partida salvo')).toBeInTheDocument();
    expect(fake.startingBalance).toMatchObject({ date: '2026-03-01', amountCents: -230000 });
    await waitFor(() => {
      expect(h.queryClient.getQueryState(balanceStatusKeys.all())?.isInvalidated).toBe(true);
    });
    expect(
      await within(section).findByRole('button', { name: 'Remover ponto de partida' }),
    ).toBeVisible();
  });

  it('já definido: vem preenchido e "Remover" volta ao começo', async () => {
    session.user = meSolo;
    fake.startingBalance = {
      date: '2026-10-31',
      amountCents: 185000,
      updatedAt: '2026-11-01T12:00:00.000Z',
    };
    const h = renderApp('/preferencias');
    const section = await openSection(h);
    expect(await within(section).findByLabelText('Data')).toHaveValue('2026-10-31');
    expect(within(section).getByRole('radio', { name: 'Tinha dinheiro' })).toBeChecked();
    expect(within(section).getByLabelText('Valor')).toHaveValue('1.850,00');
    expect(
      plain(within(section).getByTestId('starting-balance-confirmation').textContent),
    ).toContain('Em 31 de outubro de 2026 você tinha R$ 1.850,00.');

    // Pede confirmação antes (com a data e o valor); "Cancelar" não remove nada.
    await h.user.click(within(section).getByRole('button', { name: 'Remover ponto de partida' }));
    let dialog = await h.screen.findByRole('alertdialog', { name: 'Remover o ponto de partida?' });
    expect(plain(dialog.textContent)).toContain(
      'Remover o ponto de partida de 31/10/2026 (tinha R$ 1.850,00)? Os números do Status financeiro voltam a contar desde o primeiro lançamento.',
    );
    await h.user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => {
      expect(h.screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    expect(fake.startingBalance).not.toBeNull();
    expect(within(section).getByLabelText('Valor')).toHaveValue('1.850,00');

    // Confirmar remove.
    await h.user.click(within(section).getByRole('button', { name: 'Remover ponto de partida' }));
    dialog = await h.screen.findByRole('alertdialog', { name: 'Remover o ponto de partida?' });
    await h.user.click(within(dialog).getByRole('button', { name: 'Remover ponto de partida' }));
    expect(await h.screen.findByText('Ponto de partida removido')).toBeInTheDocument();
    expect(fake.startingBalance).toBeNull();
    await waitFor(() => {
      expect(within(section).getByLabelText('Valor')).toHaveValue('');
    });
    expect(
      within(section).queryByRole('button', { name: 'Remover ponto de partida' }),
    ).not.toBeInTheDocument();
  });

  it('data futura e valor vazio não vão ao servidor', async () => {
    session.user = meSolo;
    const h = renderApp('/preferencias');
    const section = await openSection(h);
    const date = await within(section).findByLabelText('Data');
    setDate(date, addDays(civilDateOf(new Date()), 1));
    await h.user.click(within(section).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => {
      expect(date).toHaveAccessibleDescription(/Use hoje ou uma data passada/);
    });
    expect(within(section).getByLabelText('Valor')).toHaveAccessibleDescription(
      /Digite um valor, como 2\.300,00/,
    );
    expect(fake.startingBalance).toBeNull();
  });

  it('erro do servidor no valor aparece no campo e desfaz o otimista', async () => {
    session.user = meSolo;
    server.use(
      http.put('*/api/me/starting-balance', () =>
        problem(422, 'validation_error', 'Dados inválidos.', {
          errors: [{ path: 'amountCents', message: 'Valor fora do limite (até R$ 100 milhões)' }],
        }),
      ),
    );
    const h = renderApp('/preferencias');
    const section = await openSection(h);
    setDate(await within(section).findByLabelText('Data'), '2026-03-01');
    const amount = within(section).getByLabelText('Valor');
    await h.user.type(amount, '45');
    await h.user.click(within(section).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => {
      expect(amount).toHaveAccessibleDescription(/Valor fora do limite/);
    });
    expect(
      within(section).queryByRole('button', { name: 'Remover ponto de partida' }),
    ).not.toBeInTheDocument();
  });

  it('erro ao carregar: mensagem e "Tentar de novo"', async () => {
    session.user = meSolo;
    fake.failures.set('/api/me/starting-balance', 500);
    const h = renderApp('/preferencias');
    const section = await openSection(h);
    const alert = await within(section).findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível carregar o ponto de partida.');
    fake.failures.clear();
    await h.user.click(within(alert).getByRole('button', { name: 'Tentar de novo' }));
    expect(await within(section).findByLabelText('Data')).toBeInTheDocument();
  });
});
