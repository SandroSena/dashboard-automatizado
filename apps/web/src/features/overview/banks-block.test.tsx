import type { SpendingByBankDto } from '@repo/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { meSolo, server, session } from '@/test/api-mocks';
import { thisMonth } from '@/test/fake-api';
import { plain } from '@/test/text';
import { BanksBlock } from './components/banks-block';

const MONTH = '2026-11';

/** Resposta de `spending-by-bank` (só o formato; os números são da API). */
function bankResponse(
  items: SpendingByBankDto['items'],
  o: Partial<SpendingByBankDto> = {},
): SpendingByBankDto {
  return {
    context: 'personal',
    householdId: null,
    month: MONTH,
    period: { from: '2026-11-01', to: '2026-11-30' },
    isPartialMonth: false,
    monthStatus: 'past',
    totalCents: items.reduce((a, i) => a + i.totalCents, 0),
    items,
    ...o,
  };
}

/** Os dados de exemplo do designer (novembro de 2026, painel do Sandro). */
const DESIGN_ITEMS: SpendingByBankDto['items'] = [
  { bank: 'nubank', totalCents: 412_035, count: 30, share: 0.4623 },
  { bank: 'itau', totalCents: 268_490, count: 12, share: 0.3012 },
  { bank: 'bradesco', totalCents: 121_040, count: 6, share: 0.1358 },
  { bank: null, totalCents: 57_282, count: 4, share: 0.0643 },
  { bank: 'other', totalCents: 32_500, count: 2, share: 0.0365 },
];

let lastQuery: URLSearchParams | undefined;

function useBankResponse(body: SpendingByBankDto | 'error') {
  server.use(
    http.get('*/api/dashboard/spending-by-bank', ({ request }) => {
      lastQuery = new URL(request.url).searchParams;
      return body === 'error'
        ? HttpResponse.json({ code: 'internal', status: 500, title: 'Erro' }, { status: 500 })
        : HttpResponse.json(body);
    }),
  );
}

function renderBlock({
  consolidated = false,
  month = MONTH,
}: { consolidated?: boolean; month?: string } = {}) {
  session.user = meSolo;
  const root = createRootRoute({ component: () => <Outlet /> });
  const home = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => <BanksBlock month={month} consolidated={consolidated} />,
  });
  const list = createRoute({
    getParentRoute: () => root,
    path: '/lancamentos',
    component: () => <p>Lista de lançamentos</p>,
  });
  const history = createMemoryHistory({ initialEntries: ['/'] });
  const router = createRouter({ routeTree: root.addChildren([home, list]), history });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { history, user: userEvent.setup() };
}

const figure = () => screen.getByRole('figure', { name: 'Gastos por banco' });
const rows = () => within(figure()).getAllByRole('listitem');

describe('Gastos por banco (opção A, §22)', () => {
  it('barras por banco: ordem por valor, "Sem banco" por último, cor só na barra e no marcador', async () => {
    useBankResponse(bankResponse(DESIGN_ITEMS));
    renderBlock();
    await screen.findByRole('link', { name: /^Nubank/ });
    expect(lastQuery?.get('context')).toBe('personal');
    expect(lastQuery?.get('month')).toBe(MONTH);

    expect(rows().map((r) => r.getAttribute('data-bank'))).toEqual([
      'nubank',
      'itau',
      'bradesco',
      'other',
      'none',
    ]);
    expect(plain(figure().textContent)).toContain('R$ 8.913,47 gastos em novembro');
    const nubank = rows()[0];
    if (!nubank) throw new Error('linha');
    expect(plain(nubank.textContent)).toContain('R$ 4.120,35');
    expect(nubank.textContent).toContain('46,2%');
    // Cor da marca: só no marcador e na barra (os dois decorativos); o valor fica neutro.
    const colored = nubank.querySelectorAll('.bg-bank-nubank');
    expect(colored).toHaveLength(2);
    colored.forEach((el) => {
      expect(el.closest('[aria-hidden="true"]')).not.toBeNull();
    });
    expect(within(nubank).getByText('R$ 4.120,35')).not.toHaveClass('text-bank-nubank');
    expect(rows()[3]?.querySelector('.bg-bank-other')).not.toBeNull();

    // "Sem banco": separado por um fio, nome sutil, barra vazada tracejada.
    const none = rows()[4];
    expect(none).toHaveClass('hairline-t');
    expect(none?.querySelector('.border-dashed')).not.toBeNull();
    expect(within(none ?? document.body).getByText('Sem banco')).toHaveClass('text-text-subtle');

    // Resumo para o leitor de tela.
    expect(figure()).toHaveAccessibleDescription(
      'Nubank concentra 46,2% dos gastos de novembro, seguido de Itaú (30,1%). 6,4% estão sem banco.',
    );
    const note = within(figure()).getByText(/são lançamentos de antes de o app pedir o banco\./);
    expect(note).toBeVisible();
    expect(note).toHaveTextContent(/^Sem banco são lançamentos de antes de o app pedir o banco\./);
  });

  it('cada linha leva a Lançamentos filtrados por banco e mês; "Sem banco" também', async () => {
    useBankResponse(bankResponse(DESIGN_ITEMS));
    const { history, user } = renderBlock();
    expect(await screen.findByRole('link', { name: /^Outros/ })).toHaveAttribute(
      'href',
      '/lancamentos?mes=2026-11&banco=outros',
    );
    expect(screen.getByRole('link', { name: 'Ver lançamentos sem banco' })).toHaveAttribute(
      'href',
      '/lancamentos?mes=2026-11&banco=sem',
    );
    await user.click(screen.getByRole('link', { name: /^Itaú/ }));
    await waitFor(() => {
      expect(`${history.location.pathname}${history.location.search}`).toBe(
        '/lancamentos?mes=2026-11&banco=itau',
      );
    });
  });

  it('um banco só: barra cheia e os sem gasto numa frase (não três zeros)', async () => {
    useBankResponse(bankResponse([{ bank: 'nubank', totalCents: 204_590, count: 3, share: 1 }]));
    renderBlock();
    await screen.findByRole('link', { name: /^Nubank/ });
    expect(rows()).toHaveLength(1);
    expect(screen.getByText('Nada em novembro: Bradesco, Itaú e Outros.')).toBeVisible();
    expect(screen.queryByText(/Sem banco/)).toBeNull();
  });

  it('só "Sem banco" (1º mês depois da mudança): frase que explica e leva à lista', async () => {
    useBankResponse(bankResponse([{ bank: null, totalCents: 891_347, count: 40, share: 1 }]));
    renderBlock();
    await screen.findByRole('link', { name: /^Sem banco/ });
    expect(
      screen.getByText(
        /Os gastos de novembro foram lançados antes de o app pedir o banco\. Abra um lançamento e escolha o banco para ele aparecer aqui\./,
      ),
    ).toBeVisible();
    expect(screen.queryByText(/^Nada em novembro/)).toBeNull();
    expect(figure()).toHaveAccessibleDescription('Todos os gastos de novembro estão sem banco.');
  });

  it('pior caso: R$ 1,2 milhão e fatia mínima — "< 0,1%", nunca "0,0%"', async () => {
    useBankResponse(
      bankResponse([
        { bank: 'itau', totalCents: 123_456_789, count: 1, share: 0.9647 },
        { bank: null, totalCents: 4_500_000, count: 2, share: 0.0352 },
        { bank: 'nubank', totalCents: 9_870, count: 1, share: 0.000077 },
      ]),
    );
    renderBlock();
    await screen.findByRole('link', { name: /^Itaú/ });
    expect(rows().map((r) => r.getAttribute('data-bank'))).toEqual(['itau', 'nubank', 'none']);
    expect(plain(figure().textContent)).toContain('R$ 1.279.666,59 gastos em novembro');
    const tiny = rows()[1];
    expect(tiny?.textContent).toContain('< 0,1%');
    expect(tiny?.textContent).not.toContain('0,0%');
    expect(screen.getByRole('link', { name: /^Nubank/ })).toHaveAccessibleName(/menos de 0,1%/);
    expect(screen.getByText('Nada em novembro: Bradesco e Outros.')).toBeVisible();
  });

  it('empate: desempata pela ordem fixa (Bradesco, Itaú, Nubank, Outros)', async () => {
    useBankResponse(
      bankResponse([
        { bank: 'other', totalCents: 10_000, count: 1, share: 0.25 },
        { bank: 'nubank', totalCents: 10_000, count: 1, share: 0.25 },
        { bank: 'itau', totalCents: 10_000, count: 1, share: 0.25 },
        { bank: 'bradesco', totalCents: 10_000, count: 1, share: 0.25 },
      ]),
    );
    renderBlock();
    await screen.findByRole('link', { name: /^Bradesco/ });
    expect(rows().map((r) => r.getAttribute('data-bank'))).toEqual([
      'bradesco',
      'itau',
      'nubank',
      'other',
    ]);
  });

  it('"ver tabela": Banco · % · Valor, com "Sem banco" na última linha', async () => {
    useBankResponse(bankResponse(DESIGN_ITEMS));
    const { user } = renderBlock();
    await screen.findByRole('link', { name: /^Nubank/ });
    await user.click(screen.getByRole('button', { name: 'ver tabela' }));
    const table = screen.getByRole('table', { name: 'Gasto por banco' });
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((h) => h.textContent);
    expect(headers).toEqual(['Banco', '%', 'Valor']);
    const bodyRows = within(table).getAllByRole('row').slice(1);
    expect(bodyRows.at(-1)).toHaveTextContent('Sem banco');
  });

  it('com a parte do casal ligada: continua pessoal e diz "Só gastos pessoais"', async () => {
    useBankResponse(bankResponse(DESIGN_ITEMS));
    renderBlock({ consolidated: true });
    await screen.findByRole('link', { name: /^Nubank/ });
    expect(lastQuery?.get('context')).toBe('personal');
    expect(plain(figure().textContent)).toContain('Só gastos pessoais · R$ 8.913,47 em novembro');
  });

  it('mês futuro: "Já lançado: R$ X"', async () => {
    useBankResponse(
      bankResponse([{ bank: 'nubank', totalCents: 31_290, count: 1, share: 1 }], {
        monthStatus: 'future',
      }),
    );
    renderBlock();
    await screen.findByRole('link', { name: /^Nubank/ });
    expect(plain(figure().textContent)).toContain('Já lançado: R$ 312,90');
  });

  it('vazio: frase + "Lançar o primeiro gasto"', async () => {
    useBankResponse(bankResponse([]));
    renderBlock();
    expect(await screen.findByText('Nenhum gasto em novembro')).toBeVisible();
    expect(
      screen.getByText('Quando você lançar uma despesa, ela aparece aqui separada pelo banco.'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Lançar o primeiro gasto' })).toBeVisible();
  });

  it('carregando: esqueleto; erro: frase + "Tentar de novo", que busca de novo', async () => {
    useBankResponse('error');
    const { user } = renderBlock();
    expect(await screen.findByRole('status')).toHaveTextContent(/Carregando Gastos por banco/);
    expect(await screen.findByText('Não foi possível carregar os gastos por banco.')).toBeVisible();
    useBankResponse(bankResponse(DESIGN_ITEMS));
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('link', { name: /^Nubank/ })).toBeVisible();
  });

  it('com o fake da API: só despesas pessoais por banco (o casal nunca entra)', async () => {
    renderBlock({ month: thisMonth() });
    await screen.findByRole('link', { name: /^Itaú/ });
    // Aluguel (Itaú) > Nubank (mercado, iFood, Uber, seguro) > Coco Bambu (Bradesco).
    expect(rows().map((r) => r.getAttribute('data-bank'))).toEqual(['itau', 'nubank', 'bradesco']);
  });
});
