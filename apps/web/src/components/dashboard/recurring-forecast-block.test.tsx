import type {
  ListRecurringResponse,
  RecurringDto,
  RecurringForecastDto,
  WidgetSize,
} from '@repo/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { FinanceContext } from '@/lib/finance-context';
import { HOUSEHOLD_ID, LAURA_ID, meCouple, SANDRO_ID, server, session } from '@/test/api-mocks';
import { plain } from '@/test/text';
import { RecurringForecastBlock } from './recurring-forecast-block';

const MONTH = '2026-11';
const TODAY = '2026-11-29';
const HH: FinanceContext = { kind: 'household', householdId: HOUSEHOLD_ID };
const PERSONAL: FinanceContext = { kind: 'personal' };

const id = (n: number) => `0193a000-0000-7000-8000-ab00000000${String(n).padStart(2, '0')}`;
const category = {
  id: '0193a000-0000-7000-8000-ca0000000001',
  name: 'Assinaturas',
  kind: 'expense' as const,
  systemKey: null,
  colorIndex: 3,
  customColor: null,
};

/** Um recorrente da lista (só o que o bloco lê: forma de pagamento, quem paga e o estado). */
function recurring(n: number, o: Partial<RecurringDto> = {}): RecurringDto {
  return {
    id: id(n),
    context: 'personal',
    householdId: null,
    description: `Recorrente ${String(n)}`,
    amountCents: 1_000,
    category,
    paymentMethod: 'pix',
    bank: 'itau',
    dayOfMonth: 30,
    startsOn: '2026-01-01',
    nextOccurrenceOn: '2026-11-30',
    nextOccurrences: ['2026-11-30'],
    lastOccurrenceOn: null,
    generatedCount: 0,
    status: 'active',
    canceledAt: null,
    createdByUserId: SANDRO_ID,
    paidByUserId: null,
    createdAt: '2026-01-01T12:00:00.000Z',
    ...o,
  };
}

type Item = RecurringForecastDto['items'][number];

function item(n: number, o: Partial<Item> = {}): Item {
  return {
    recurringId: id(n),
    context: 'personal',
    householdId: null,
    description: `Recorrente ${String(n)}`,
    category,
    bank: 'itau',
    chargeOn: '2026-11-30',
    amountCents: 1_000,
    yourShareCents: null,
    ...o,
  };
}

function forecast(o: Partial<RecurringForecastDto> = {}): RecurringForecastDto {
  return {
    context: 'personal',
    householdId: null,
    month: MONTH,
    period: { from: '2026-11-01', to: TODAY },
    isPartialMonth: true,
    monthStatus: 'current',
    consolidated: false,
    items: [],
    forecastCents: 0,
    spentSoFarCents: 0,
    projectedTotalCents: 0,
    yourShare: null,
    ...o,
  };
}

const queries: URLSearchParams[] = [];

function useApi({
  body,
  lists = {},
}: {
  body: RecurringForecastDto | 'error';
  lists?: { personal?: RecurringDto[]; household?: RecurringDto[] };
}) {
  queries.length = 0;
  server.use(
    http.get('*/api/dashboard/recurring-forecast', ({ request }) => {
      queries.push(new URL(request.url).searchParams);
      return body === 'error'
        ? HttpResponse.json({ code: 'internal', status: 500, title: 'Erro' }, { status: 500 })
        : HttpResponse.json(body);
    }),
    http.get('*/api/recurring', ({ request }) => {
      const context = new URL(request.url).searchParams.get('context');
      const items = (context === 'household' ? lists.household : lists.personal) ?? [];
      const res: ListRecurringResponse = {
        items,
        summary: { monthlyTotalCents: 0, yourShareCents: context === 'household' ? 0 : null },
      };
      return HttpResponse.json(res);
    }),
  );
}

function renderBlock({
  ctx = PERSONAL,
  size = 'sm',
  consolidated = false,
  month = MONTH,
}: { ctx?: FinanceContext; size?: WidgetSize; consolidated?: boolean; month?: string } = {}) {
  session.user = meCouple;
  const members = meCouple.households[0]?.members ?? [];
  const root = createRootRoute({ component: () => <Outlet /> });
  const home = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => (
      <RecurringForecastBlock
        ctx={ctx}
        month={month}
        today={TODAY}
        size={size}
        consolidatedHouseholdId={consolidated ? HOUSEHOLD_ID : undefined}
        members={members}
      />
    ),
  });
  const page = createRoute({
    getParentRoute: () => root,
    path: '/lancamentos/recorrentes',
    component: () => <p>Aba Recorrentes</p>,
  });
  const history = createMemoryHistory({ initialEntries: ['/'] });
  const router = createRouter({ routeTree: root.addChildren([home, page]), history });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { history, user: userEvent.setup() };
}

const block = () => screen.getByRole('region', { name: 'Previsto do mês' });
const totals = () => {
  const dl = block().querySelector('dl');
  if (!dl) throw new Error('sem dl');
  return dl;
};
/** Linhas da lista (o resumo lido pelo leitor de tela vem primeiro em cada item). */
const rows = () => within(within(block()).getByRole('list')).getAllByRole('listitem');

describe('Previsto do mês (§23.3)', () => {
  it('pessoal: dois totais, a conta escrita, a lista com "Itaú · Pix" e o rodapé', async () => {
    useApi({
      body: forecast({
        items: [item(1, { description: 'Curso de inglês', amountCents: 38_900 })],
        forecastCents: 38_900,
        spentSoFarCents: 412_350,
        projectedTotalCents: 451_250,
      }),
      lists: { personal: [recurring(1)] },
    });
    renderBlock();
    await within(await screen.findByRole('region', { name: 'Previsto do mês' })).findByText(
      'Curso de inglês',
    );
    expect(queries[0]?.get('context')).toBe('personal');
    expect(queries[0]?.get('month')).toBe(MONTH);
    expect(queries[0]?.has('consolidated')).toBe(false);
    expect(plain(block().textContent)).toContain('Recorrentes que ainda vão cair em novembro');

    const dl = totals();
    const terms = within(dl)
      .getAllByRole('term')
      .map((t) => t.textContent);
    expect(terms).toEqual(['Ainda vai cair', 'Fim do mês com os recorrentes']);
    const values = within(dl)
      .getAllByRole('definition')
      .map((d) => plain(d.textContent));
    expect(values).toEqual(['R$ 389,00', 'R$ 4.512,50', 'Gasto até agora R$ 4.123,50 + R$ 389,00']);
    // Valor neutro (cor de texto), nunca vermelho: não é despesa feita.
    for (const money of within(dl).getAllByText('R$ 389,00')) {
      expect(money).not.toHaveClass('text-negative');
    }
    expect(plain(block().textContent)).not.toMatch(/estimativa/i);

    const list = within(block()).getByRole('list', {
      name: 'Recorrentes que ainda vão cair em novembro',
    });
    const [row] = within(list).getAllByRole('listitem');
    expect(plain(row?.textContent ?? '')).toContain(
      '30 de novembro, Curso de inglês, R$ 389,00, Itaú, Pix',
    );
    expect(within(row ?? document.body).getByText('Itaú · Pix')).toBeInTheDocument();
    expect(within(row ?? document.body).getByText('Curso de inglês')).toHaveAttribute(
      'title',
      'Curso de inglês',
    );
    // Linhas não abrem nada (leitura): nenhum botão no bloco.
    expect(within(block()).queryByRole('button')).not.toBeInTheDocument();
    expect(within(block()).getByRole('link', { name: 'ver recorrentes' })).toHaveAttribute(
      'href',
      '/lancamentos/recorrentes?escopo=pessoal',
    );
  });

  it('cobrança de hoje ainda não lançada aparece como "hoje"', async () => {
    useApi({
      body: forecast({
        items: [
          item(1, { description: 'Spotify', chargeOn: TODAY, amountCents: 2_190 }),
          item(2, { description: 'Curso de inglês', amountCents: 38_900 }),
        ],
        forecastCents: 41_090,
        spentSoFarCents: 100_000,
        projectedTotalCents: 141_090,
      }),
      lists: {
        personal: [recurring(1, { paymentMethod: 'credit', bank: 'nubank' }), recurring(2)],
      },
    });
    renderBlock();
    await within(await screen.findByRole('region', { name: 'Previsto do mês' })).findByText(
      'Spotify',
    );
    const [first, second] = rows();
    expect(within(first ?? document.body).getByText('hoje')).toHaveClass('font-semibold');
    expect(plain(first?.textContent ?? '')).toContain('hoje, 29 de novembro, Spotify, R$ 21,90');
    expect(within(second ?? document.body).getByText('30 nov')).toBeInTheDocument();
  });

  it('Pequeno mostra 3 itens e "e mais N · R$ Z"', async () => {
    const items = Array.from({ length: 7 }, (_, i) =>
      item(i + 1, { amountCents: (i + 1) * 1_000 }),
    );
    const body = forecast({
      items,
      forecastCents: 28_000,
      spentSoFarCents: 0,
      projectedTotalCents: 28_000,
    });
    useApi({ body, lists: { personal: items.map((_, i) => recurring(i + 1)) } });
    renderBlock();
    await within(await screen.findByRole('region', { name: 'Previsto do mês' })).findByText(
      'Recorrente 1',
    );
    expect(rows()).toHaveLength(4);
    // 4 + 5 + 6 + 7 = R$ 220,00 nos quatro que não couberam.
    expect(plain(rows().at(-1)?.textContent ?? '')).toBe('e mais 4 · R$ 220,00');
  });

  it('Médio: 5 itens + "e mais 2"', async () => {
    const items = Array.from({ length: 7 }, (_, i) => item(i + 1, { amountCents: 1_000 }));
    useApi({
      body: forecast({ items, forecastCents: 7_000, projectedTotalCents: 7_000 }),
      lists: { personal: items.map((_, i) => recurring(i + 1)) },
    });
    renderBlock({ size: 'md' });
    await within(await screen.findByRole('region', { name: 'Previsto do mês' })).findByText(
      'Recorrente 5',
    );
    expect(rows()).toHaveLength(6);
    expect(plain(rows().at(-1)?.textContent ?? '')).toBe('e mais 2 · R$ 20,00');
  });

  it('casal: valores cheios, "Sua metade" sob cada total, ponto da pessoa e "Laura paga"', async () => {
    useApi({
      body: forecast({
        context: 'household',
        householdId: HOUSEHOLD_ID,
        items: [
          item(1, {
            context: 'household',
            householdId: HOUSEHOLD_ID,
            bank: null,
            description: 'Internet',
            chargeOn: '2026-11-30',
            amountCents: 11_990,
            yourShareCents: 5_995,
          }),
        ],
        forecastCents: 11_990,
        spentSoFarCents: 300_000,
        projectedTotalCents: 311_990,
        yourShare: { forecastCents: 5_995, spentSoFarCents: 150_000, projectedTotalCents: 155_995 },
      }),
      lists: {
        household: [
          recurring(1, {
            context: 'household',
            householdId: HOUSEHOLD_ID,
            bank: null,
            paidByUserId: LAURA_ID,
            createdByUserId: LAURA_ID,
          }),
        ],
      },
    });
    renderBlock({ ctx: HH, size: 'md' });
    await within(await screen.findByRole('region', { name: 'Previsto do mês' })).findByText(
      'Internet',
    );
    expect(queries[0]?.get('context')).toBe('household');
    expect(queries[0]?.get('householdId')).toBe(HOUSEHOLD_ID);
    const values = within(totals())
      .getAllByRole('definition')
      .map((d) => plain(d.textContent));
    expect(values).toEqual([
      'R$ 119,90',
      'Sua metade: R$ 59,95',
      'R$ 3.119,90',
      'Gasto até agora R$ 3.000,00 + R$ 119,90',
      'Sua metade: R$ 1.559,95',
    ]);
    const [row] = rows();
    expect(within(row ?? document.body).getByText('Laura paga')).toBeInTheDocument();
    expect(row?.querySelector('.bg-member-b')).not.toBeNull();
    expect(plain(row?.textContent ?? '')).toContain(
      '30 de novembro, Internet, R$ 119,90, Laura paga',
    );
    expect(within(block()).getByRole('link', { name: 'ver recorrentes' })).toHaveAttribute(
      'href',
      '/lancamentos/recorrentes?escopo=casal',
    );
  });

  it('com a parte do casal: consolidated=true, subtítulo próprio e "Casal · Sua parte" pela sua parte', async () => {
    useApi({
      body: forecast({
        consolidated: true,
        items: [
          item(1, { description: 'Curso de inglês', amountCents: 38_900 }),
          item(2, {
            context: 'household',
            householdId: HOUSEHOLD_ID,
            bank: null,
            description: 'Internet',
            amountCents: 11_990,
            yourShareCents: 5_995,
          }),
        ],
        forecastCents: 44_895,
        spentSoFarCents: 500_000,
        projectedTotalCents: 544_895,
      }),
      lists: {
        personal: [recurring(1)],
        household: [recurring(2, { context: 'household', householdId: HOUSEHOLD_ID, bank: null })],
      },
    });
    renderBlock({ consolidated: true });
    await within(await screen.findByRole('region', { name: 'Previsto do mês' })).findByText(
      'Internet',
    );
    expect(queries[0]?.get('consolidated')).toBe('true');
    expect(plain(block().textContent)).toContain('Com a sua parte do casal');
    expect(plain(block().textContent)).not.toContain('Só recorrentes pessoais');
    expect(plain(block().textContent)).not.toContain('Sua metade');
    const [personal, couple] = rows();
    expect(within(personal ?? document.body).getByText('Itaú · Pix')).toBeInTheDocument();
    expect(within(couple ?? document.body).getByText('Casal · Sua parte')).toBeInTheDocument();
    expect(within(couple ?? document.body).getByText('R$ 59,95')).toBeInTheDocument();
    expect(plain(within(totals()).getAllByRole('definition')[0]?.textContent ?? '')).toBe(
      'R$ 448,95',
    );
  });

  it('mês futuro: "previstos para", "Já lançado" e os ativos do mês', async () => {
    useApi({
      body: forecast({
        month: '2027-02',
        monthStatus: 'future',
        isPartialMonth: false,
        items: [item(1, { description: 'Academia', chargeOn: '2027-02-10', amountCents: 12_990 })],
        forecastCents: 12_990,
        spentSoFarCents: 31_300,
        projectedTotalCents: 44_290,
      }),
      lists: { personal: [recurring(1)] },
    });
    renderBlock({ month: '2027-02' });
    await within(await screen.findByRole('region', { name: 'Previsto do mês' })).findByText(
      'Academia',
    );
    expect(plain(block().textContent)).toContain('Recorrentes previstos para fevereiro');
    expect(
      within(block()).getByRole('list', { name: 'Recorrentes previstos para fevereiro' }),
    ).toBeInTheDocument();
    expect(within(rows()[0] ?? document.body).getByText('10 fev')).toBeInTheDocument();
    expect(plain(totals().textContent)).toContain('Já lançado R$ 313,00 + R$ 129,90');
    expect(plain(totals().textContent)).not.toContain('Gasto até agora');
  });

  it('nenhum recorrente ativo: "Nenhum gasto recorrente." + "Criar recorrente" no escopo', async () => {
    useApi({
      body: forecast(),
      lists: { personal: [recurring(1, { status: 'canceled', nextOccurrenceOn: null })] },
    });
    const { history, user } = renderBlock();
    expect(await screen.findByText('Nenhum gasto recorrente.')).toBeInTheDocument();
    const region = block();
    const create = within(region).getByRole('link', { name: 'Criar recorrente' });
    expect(create).toHaveAttribute(
      'href',
      '/lancamentos/recorrentes?escopo=pessoal&recorrente=novo',
    );
    await user.click(create);
    expect(await screen.findByText('Aba Recorrentes')).toBeInTheDocument();
    expect(history.location.pathname).toBe('/lancamentos/recorrentes');
  });

  it('mês corrente com tudo lançado: frase + "ver recorrentes", sem totais', async () => {
    useApi({ body: forecast({ spentSoFarCents: 100_000 }), lists: { personal: [recurring(1)] } });
    renderBlock();
    expect(
      await screen.findByText('Os recorrentes de novembro já foram todos lançados.'),
    ).toBeInTheDocument();
    const region = block();
    expect(within(region).getByRole('link', { name: 'ver recorrentes' })).toBeInTheDocument();
    expect(region.querySelector('dl')).toBeNull();
  });

  it('mês passado: "Mês encerrado", sem totais', async () => {
    useApi({
      body: forecast({ monthStatus: 'past', isPartialMonth: false }),
      lists: { personal: [recurring(1)] },
    });
    renderBlock();
    expect(
      await screen.findByText('Mês encerrado: os recorrentes já foram lançados.'),
    ).toBeInTheDocument();
    const region = block();
    expect(region.querySelector('dl')).toBeNull();
  });

  it('erro: "Não foi possível carregar" com "Tentar de novo"', async () => {
    useApi({ body: 'error', lists: { personal: [recurring(1)] } });
    renderBlock();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível carregar o previsto do mês.');
    expect(within(alert).getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('carregando: skeleton anunciado', () => {
    useApi({ body: forecast(), lists: { personal: [recurring(1)] } });
    renderBlock();
    // O router monta na hora; o status aparece antes da resposta.
    return screen.findByText('Carregando o previsto do mês…');
  });

  it('pior caso: descrição longa vai a 2 linhas no celular e 1 no desktop (com title) e valor grande não quebra', async () => {
    const long =
      'Mensalidade da pós-graduação em Gestão Financeira e Controladoria — turma noturna';
    useApi({
      body: forecast({
        items: [item(1, { description: long, amountCents: 9_999_999_99, bank: 'other' })],
        forecastCents: 9_999_999_99,
        spentSoFarCents: 1_234_567_89,
        projectedTotalCents: 11_234_567_88,
      }),
      lists: { personal: [recurring(1, { paymentMethod: null, bank: 'other' })] },
    });
    renderBlock();
    const region = await screen.findByRole('region', { name: 'Previsto do mês' });
    const desc = await within(region).findByText(long);
    expect(desc).toHaveClass('line-clamp-2', 'desktop:line-clamp-1');
    expect(desc).toHaveAttribute('title', long);
    // Sem forma de pagamento: só o banco, sem "·" sobrando.
    expect(within(region).getByText('Outros')).toBeInTheDocument();
    for (const money of region.querySelectorAll('[data-cents]')) {
      expect(money).toHaveClass('whitespace-nowrap');
    }
  });
});
