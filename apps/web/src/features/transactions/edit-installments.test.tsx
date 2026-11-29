import { waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { HOUSEHOLD_ID, LAURA_ID, meCouple, meSolo, server, session } from '@/test/api-mocks';
import { addPurchase, CAT, fake, thisMonth } from '@/test/fake-api';
import { setMedia } from '@/test/match-media';
import { renderApp, type AppHarness } from '@/test/render-app';
import { addMonths } from '@/lib/format';

const DESKTOP = '(min-width: 64rem)';
const WIDE_HEADER = '(min-width: 80rem)';
const GROUP = 'Aplicar as alterações em';

/** Seguro do carro, 10x de R$ 312,90, começou 2 meses atrás (dia 08). */
function seedSeguro(o: { categoryId?: string; paidByUserId?: string } = {}) {
  fake.transactions = fake.transactions.filter((t) => t.description !== 'Seguro do carro');
  return addPurchase({
    description: 'Seguro do carro',
    installmentCents: 31_290,
    count: 10,
    firstDate: `${addMonths(thisMonth(), -2)}-08`,
    categoryId: o.categoryId ?? CAT.transport,
    ...(o.paidByUserId ? { paidByUserId: o.paidByUserId } : {}),
  });
}

const parcels = (groupId: string) =>
  fake.transactions
    .filter((t) => t.installment?.groupId === groupId)
    .sort((a, b) => (a.installment?.number ?? 0) - (b.installment?.number ?? 0));

function idOf(groupId: string, number: number): string {
  const t = parcels(groupId).find((x) => x.installment?.number === number);
  if (!t) throw new Error('parcela');
  return t.id;
}

async function pickOption(h: AppHarness, label: string, option: string) {
  await h.user.click(h.screen.getByRole('combobox', { name: label }));
  await h.user.click(await h.screen.findByRole('option', { name: option }));
}

async function openEditor(path: string) {
  setMedia(DESKTOP, true);
  setMedia(WIDE_HEADER, true);
  const h = renderApp(path);
  const editor = await h.screen.findByRole('dialog', { name: 'Editar lançamento' });
  await within(editor).findByLabelText('Descrição');
  return { h, editor };
}

describe('Editar parcelas: só esta / esta e as próximas / todas', () => {
  it('"Todas as parcelas da compra" muda banco e categoria de todas e avisa quantas', async () => {
    session.user = meSolo;
    const g = seedSeguro();
    const { h, editor } = await openEditor(`/lancamentos?lancamento=${idOf(g, 3)}`);
    const group = within(editor).getByRole('group', { name: GROUP });
    // Padrão: só esta parcela; as três opções com a faixa de parcelas.
    expect(within(group).getByRole('radio', { name: /Só esta parcela/ })).toBeChecked();
    expect(group).toHaveTextContent('Parcelas 3 a 10.');
    expect(group).toHaveTextContent('Parcelas 1 a 10.');
    expect(group).toHaveAccessibleDescription(
      'Nas outras parcelas mudam só categoria, descrição, forma de pagamento e banco.',
    );

    await pickOption(h, 'Categoria', 'Lazer');
    await h.user.click(within(editor).getByRole('radio', { name: 'Itaú' }));
    await h.user.click(within(group).getByRole('radio', { name: /Todas as parcelas da compra/ }));
    await h.user.click(within(editor).getByRole('button', { name: 'Salvar parcelas' }));

    expect(await h.screen.findByText('10 parcelas atualizadas')).toBeInTheDocument();
    const all = parcels(g);
    expect(all).toHaveLength(10);
    expect(all.every((t) => t.bank === 'itau' && t.category.id === CAT.leisure)).toBe(true);
    // Valor e data de cada parcela não mudam.
    expect(all.every((t) => t.amountCents === 31_290)).toBe(true);
  });

  it('"Esta e as próximas" muda só da parcela escolhida em diante', async () => {
    session.user = meSolo;
    const g = seedSeguro();
    const { h, editor } = await openEditor(`/lancamentos?lancamento=${idOf(g, 3)}`);
    const description = within(editor).getByLabelText('Descrição');
    await h.user.clear(description);
    await h.user.type(description, 'Seguro auto');
    await h.user.click(within(editor).getByRole('radio', { name: /Esta e as próximas/ }));
    await h.user.click(within(editor).getByRole('button', { name: 'Salvar parcelas' }));

    expect(await h.screen.findByText('8 parcelas atualizadas')).toBeInTheDocument();
    const names = parcels(g).map((t) => t.description);
    expect(names.slice(0, 2)).toEqual(['Seguro do carro', 'Seguro do carro']);
    expect(names.slice(2).every((d) => d === 'Seguro auto')).toBe(true);
  });

  it('valor alterado: as opções em lote ficam indisponíveis, com o motivo, e salva só esta', async () => {
    session.user = meSolo;
    const g = seedSeguro();
    const bodies: unknown[] = [];
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'PATCH')
        void request
          .clone()
          .json()
          .then((b) => bodies.push(b));
    });
    const { h, editor } = await openEditor(`/lancamentos?lancamento=${idOf(g, 3)}`);
    const group = within(editor).getByRole('group', { name: GROUP });
    // Escolheu "Todas" e depois mudou o valor: volta para "Só esta parcela".
    await h.user.click(within(group).getByRole('radio', { name: /Todas as parcelas/ }));
    const valor = within(editor).getByLabelText('Valor');
    await h.user.clear(valor);
    await h.user.type(valor, '300');

    expect(within(group).getByRole('radio', { name: /Só esta parcela/ })).toBeChecked();
    expect(within(group).getByRole('radio', { name: /Esta e as próximas/ })).toBeDisabled();
    expect(within(group).getByRole('radio', { name: /Todas as parcelas/ })).toBeDisabled();
    expect(group).toHaveAccessibleDescription('Valor, data e tipo mudam só nesta parcela.');
    await h.user.click(within(editor).getByRole('button', { name: 'Salvar alterações' }));

    expect(await h.screen.findByText('Lançamento atualizado')).toBeInTheDocument();
    expect(parcels(g).map((t) => t.amountCents)).toEqual([
      31_290, 31_290, 30_000, 31_290, 31_290, 31_290, 31_290, 31_290, 31_290, 31_290,
    ]);
    await waitFor(() => {
      expect(bodies).toEqual([{ amountCents: 30_000 }]);
    });
    server.events.removeAllListeners();
  });

  it('lançamento não parcelado: sem escolha de parcelas', async () => {
    session.user = meSolo;
    const uber = fake.transactions.find((t) => t.description === 'Uber');
    if (!uber) throw new Error('Uber');
    const { editor } = await openEditor(`/lancamentos?lancamento=${uber.id}`);
    await within(editor).findByLabelText('Descrição');
    expect(within(editor).queryByRole('group', { name: GROUP })).not.toBeInTheDocument();
    expect(within(editor).getByRole('button', { name: 'Salvar alterações' })).toBeVisible();
  });

  it('422 do servidor no escopo: a mensagem aparece no grupo e nada muda', async () => {
    session.user = meSolo;
    const g = seedSeguro();
    server.use(
      http.patch('*/api/transactions/:id', () =>
        HttpResponse.json(
          {
            type: 'urn:financas:problem:validation_failed',
            title: 'Erro',
            status: 422,
            code: 'validation_failed',
            detail: 'Dados inválidos',
            errors: [
              {
                path: 'scope',
                message: 'Valor, data e tipo só podem ser alterados numa parcela por vez',
              },
            ],
          },
          { status: 422, headers: { 'content-type': 'application/problem+json' } },
        ),
      ),
    );
    const { h, editor } = await openEditor(`/lancamentos?lancamento=${idOf(g, 3)}`);
    const description = within(editor).getByLabelText('Descrição');
    await h.user.clear(description);
    await h.user.type(description, 'Seguro auto');
    await h.user.click(within(editor).getByRole('radio', { name: /Todas as parcelas/ }));
    await h.user.click(within(editor).getByRole('button', { name: 'Salvar parcelas' }));

    expect(
      await within(editor).findByText(
        'Valor, data e tipo só podem ser alterados numa parcela por vez',
      ),
    ).toBeVisible();
    // O foco vai para o grupo (a opção marcada).
    expect(within(editor).getByRole('radio', { name: /Todas as parcelas/ })).toHaveFocus();
    expect(h.screen.getByRole('dialog', { name: 'Editar lançamento' })).toBeVisible();
    expect(parcels(g).every((t) => t.description === 'Seguro do carro')).toBe(true);
  });

  it('parcela antiga sem banco: "Todas" ainda exige escolher o banco', async () => {
    session.user = meSolo;
    const g = seedSeguro();
    for (const t of parcels(g)) t.bank = null;
    const { h, editor } = await openEditor(`/lancamentos?lancamento=${idOf(g, 3)}`);
    await pickOption(h, 'Categoria', 'Lazer');
    await h.user.click(within(editor).getByRole('radio', { name: /Todas as parcelas/ }));
    await h.user.click(within(editor).getByRole('button', { name: 'Salvar parcelas' }));
    expect(await within(editor).findByText('Escolha o banco.')).toBeVisible();
    expect(parcels(g).every((t) => t.category.id === CAT.transport)).toBe(true);

    await h.user.click(within(editor).getByRole('radio', { name: 'Bradesco' }));
    await h.user.click(within(editor).getByRole('button', { name: 'Salvar parcelas' }));
    expect(await h.screen.findByText('10 parcelas atualizadas')).toBeInTheDocument();
    expect(parcels(g).every((t) => t.bank === 'bradesco' && t.category.id === CAT.leisure)).toBe(
      true,
    );
  });

  it('casal: "Todas" troca quem pagou em todas as parcelas', async () => {
    session.user = meCouple;
    const g = seedSeguro({ categoryId: CAT.hhHome, paidByUserId: meCouple.id });
    const { h, editor } = await openEditor(`/lancamentos?escopo=casal&lancamento=${idOf(g, 5)}`);
    const group = within(editor).getByRole('group', { name: GROUP });
    expect(group).toHaveAccessibleDescription(
      'Nas outras parcelas mudam só categoria, descrição, forma de pagamento e quem pagou.',
    );
    await h.user.click(within(editor).getByRole('radio', { name: 'Laura' }));
    await h.user.click(within(group).getByRole('radio', { name: /Todas as parcelas/ }));
    await h.user.click(within(editor).getByRole('button', { name: 'Salvar parcelas' }));
    expect(await h.screen.findByText('10 parcelas atualizadas')).toBeInTheDocument();
    const all = parcels(g);
    expect(all.every((t) => t.paidByUserId === LAURA_ID && t.householdId === HOUSEHOLD_ID)).toBe(
      true,
    );
  });
});
