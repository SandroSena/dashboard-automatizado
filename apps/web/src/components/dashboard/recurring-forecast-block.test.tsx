import type {
  ForecastTransactionItemDto,
  ListRecurringResponse,
  RecurringDto,
  RecurringForecastDetailsDto,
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
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import type { FinanceContext } from '@/lib/finance-context';
import {
  HOUSEHOLD_ID,
  LAURA_ID,
  meCouple,
  SANDRO_ID,
  server,
  session,
  transaction,
} from '@/test/api-mocks';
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
    type: 'expense',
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
    recurringCents: 0,
    scheduledCents: 0,
    forecastCents: 0,
    spentSoFarCents: 0,
    projectedTotalCents: 0,
    yourShare: null,
    ...o,
  };
}

/** Uma despesa da conta completa (o lançamento + a parte de quem vê). */
function tx(n: number, o: Partial<ForecastTransactionItemDto> = {}): ForecastTransactionItemDto {
  return {
    ...transaction({
      id: `0193a000-0000-7000-8000-ee00000000${String(n).padStart(2, '0')}`,
      description: `Despesa ${String(n)}`,
      occurredOn: '2026-11-10',
    }),
    yourShareCents: null,
    ...o,
  };
}

/** Os detalhes a partir do bloco: mesmos totais + as três listas. */
function details(
  f: RecurringForecastDto,
  o: Partial<Pick<RecurringForecastDetailsDto, 'spent' | 'scheduled' | 'recurring'>> = {},
): RecurringForecastDetailsDto {
  const empty = { count: 0, totalCents: 0, yourShareCents: null, truncated: false, items: [] };
  const { items, ...totals } = f;
  return {
    ...totals,
    spent: { ...empty, totalCents: f.spentSoFarCents },
    scheduled: { ...empty, totalCents: f.scheduledCents },
    recurring: {
      ...empty,
      count: items.length,
      totalCents: f.recurringCents,
      items,
    },
    ...o,
  };
}

const queries: URLSearchParams[] = [];
const detailQueries: URLSearchParams[] = [];

function useApi({
  body,
  lists = {},
  detailsBody,
}: {
  body: RecurringForecastDto | 'error';
  lists?: { personal?: RecurringDto[]; household?: RecurringDto[] };
  detailsBody?: RecurringForecastDetailsDto | 'error';
}) {
  queries.length = 0;
  detailQueries.length = 0;
  server.use(
    http.get('*/api/dashboard/recurring-forecast/details', ({ request }) => {
      detailQueries.push(new URL(request.url).searchParams);
      return !detailsBody || detailsBody === 'error'
        ? HttpResponse.json({ code: 'internal', status: 500, title: 'Erro' }, { status: 500 })
        : HttpResponse.json(detailsBody);
    }),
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
        summary: {
          monthlyTotalCents: 0,
          monthlyIncomeCents: 0,
          yourShareCents: context === 'household' ? 0 : null,
        },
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
  const launches = createRoute({
    getParentRoute: () => root,
    path: '/lancamentos',
    component: () => <p>Aba Lançamentos</p>,
  });
  const history = createMemoryHistory({ initialEntries: ['/'] });
  const router = createRouter({ routeTree: root.addChildren([home, page, launches]), history });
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
    // As linhas do bloco não abrem nada; só os dois totais são botões (abrem a conta completa).
    expect(
      within(block())
        .getAllByRole('button')
        .map((b) => plain(b.getAttribute('aria-label') ?? '')),
    ).toEqual([
      'Ainda vai cair, R$ 389,00. Ver a conta completa',
      'Fim do mês com os recorrentes, R$ 4.512,50. Ver a conta completa',
    ]);
    for (const b of within(block()).getAllByRole('button')) {
      expect(b).toHaveAttribute('aria-haspopup', 'dialog');
    }
    // Nada da conta completa é buscado antes de abrir o painel.
    expect(detailQueries).toHaveLength(0);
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
        yourShare: {
          recurringCents: 5_995,
          scheduledCents: 0,
          forecastCents: 5_995,
          spentSoFarCents: 150_000,
          projectedTotalCents: 155_995,
        },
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

  it('só receita recorrente ativa conta como nenhum gasto recorrente', async () => {
    useApi({
      body: forecast(),
      lists: { personal: [recurring(1, { type: 'income', description: 'Salário fixo' })] },
    });
    renderBlock();
    expect(await screen.findByText('Nenhum gasto recorrente.')).toBeInTheDocument();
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

// ─── Conta completa (C1 + P1 + B1, `opcoes-previsto-detalhes`) ───────────────────────────────

/** Nome acessível com o espaço fino do `formatMoney` (U+00A0) trocado por espaço comum. */
const named = (expected: string) => (name: string) => plain(name) === expected;

const GROUP = '0193a000-0000-7000-8000-9a0000000001';

/** Pessoal, novembro em andamento: 2 despesas até hoje + o Curso de inglês do dia 30. */
function personalScenario() {
  const f = forecast({
    items: [item(1, { description: 'Curso de inglês', amountCents: 38_900 })],
    recurringCents: 38_900,
    forecastCents: 38_900,
    spentSoFarCents: 50_000,
    projectedTotalCents: 88_900,
  });
  const spent = [
    tx(1, {
      description: 'Spotify',
      occurredOn: '2026-11-03',
      amountCents: 20_000,
      paymentMethod: 'credit',
      recurringId: id(9),
    }),
    tx(2, { description: 'Mercado', occurredOn: '2026-11-05', amountCents: 30_000 }),
  ];
  return {
    f,
    d: details(f, {
      spent: { count: 2, totalCents: 50_000, yourShareCents: null, truncated: false, items: spent },
    }),
  };
}

const panel = () => screen.findByRole('dialog', { name: 'Novembro de 2026' });
const sumRows = (p: HTMLElement) =>
  within(within(p).getByRole('table', { name: 'A conta do mês' }))
    .getAllByRole('row')
    .map((r) => plain(r.textContent));
const rowNames = (p: HTMLElement, list: string) =>
  within(within(p).getByRole('list', { name: list }))
    .getAllByRole('button')
    .map((b) => plain(b.getAttribute('aria-label') ?? ''));
const openFull = async (user: ReturnType<typeof userEvent.setup>) => {
  const region = await screen.findByRole('region', { name: 'Previsto do mês' });
  await user.click(
    await within(region).findByRole('button', { name: /^Fim do mês com os recorrentes/ }),
  );
};

describe('Previsto do mês — a conta completa', () => {
  it('"Fim do mês" abre o painel (busca os detalhes só agora): a conta, as duas partes inteiras e o rodapé', async () => {
    const { f, d } = personalScenario();
    useApi({ body: f, detailsBody: d, lists: { personal: [recurring(1)] } });
    const { user, history } = renderBlock();
    const open = await within(
      await screen.findByRole('region', { name: 'Previsto do mês' }),
    ).findByRole('button', {
      name: named('Fim do mês com os recorrentes, R$ 889,00. Ver a conta completa'),
    });
    expect(detailQueries).toHaveLength(0);
    await user.click(open);

    const p = await panel();
    expect(history.location.search).toContain('previsto=true');
    expect(detailQueries[0]?.get('context')).toBe('personal');
    expect(detailQueries[0]?.get('month')).toBe(MONTH);
    expect(detailQueries[0]?.has('consolidated')).toBe(false);
    expect(within(p).getByText('Previsto do mês · Pessoal')).toBeInTheDocument();
    expect(within(p).getByText('Em andamento · hoje é 29 de novembro')).toBeInTheDocument();

    await within(p).findByRole('list', { name: 'Gasto até agora em novembro' });
    expect(sumRows(p)).toEqual([
      'Gasto até agora2 lançamentosR$ 500,00',
      '+ Ainda vai cair1 recorrenteR$ 389,00',
      '= Fim do mês com os recorrentesR$ 889,00',
    ]);
    expect(rowNames(p, 'Gasto até agora em novembro')).toEqual([
      '3 de novembro, Spotify, R$ 200,00, recorrente, Restaurantes, Nubank, Crédito',
      '5 de novembro, Mercado, R$ 300,00, Restaurantes, Nubank, Pix',
    ]);
    expect(plain(p.textContent)).toContain('Despesas lançadas de 1º de novembro até hoje.');
    expect(rowNames(p, 'Recorrentes que ainda vão cair em novembro')).toEqual([
      '30 de novembro, Curso de inglês, R$ 389,00, previsto, Assinaturas, Itaú, Pix',
    ]);
    expect(within(p).getByText('Previsto')).toBeInTheDocument();
    expect(within(p).getByRole('link', { name: 'Ver em Lançamentos' })).toHaveAttribute(
      'href',
      '/lancamentos?escopo=pessoal&mes=2026-11&tipo=despesa&proximos=aberto',
    );
    expect(within(p).getByRole('link', { name: 'Ver recorrentes' })).toHaveAttribute(
      'href',
      '/lancamentos/recorrentes?escopo=pessoal',
    );

    // Esc fecha, tira o `previsto` da URL e devolve o foco ao valor clicado.
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(history.location.search).not.toContain('previsto');
    await waitFor(() => {
      expect(open).toHaveFocus();
    });
  });

  it('"Ainda vai cair" e "e mais N · R$ Z" também abrem; o painel lista todos os recorrentes', async () => {
    const items = Array.from({ length: 4 }, (_, i) =>
      item(i + 1, { amountCents: (i + 1) * 1_000 }),
    );
    const f = forecast({
      items,
      recurringCents: 10_000,
      forecastCents: 10_000,
      projectedTotalCents: 10_000,
    });
    useApi({
      body: f,
      detailsBody: details(f),
      lists: { personal: items.map((_, i) => recurring(i + 1)) },
    });
    const { user, history } = renderBlock();
    const region = await screen.findByRole('region', { name: 'Previsto do mês' });
    await user.click(
      await within(region).findByRole('button', {
        name: named('e mais 1, R$ 40,00. Ver a conta completa'),
      }),
    );
    let p = await panel();
    await waitFor(() => {
      expect(rowNames(p, 'Recorrentes que ainda vão cair em novembro')).toHaveLength(4);
    });
    expect(plain(p.textContent)).toContain('Nenhuma despesa lançada em novembro até hoje.');
    await user.click(within(p).getByRole('button', { name: 'Fechar' }));
    await waitFor(() => {
      expect(history.location.search).not.toContain('previsto');
    });

    await user.click(
      within(region).getByRole('button', {
        name: named('Ainda vai cair, R$ 100,00. Ver a conta completa'),
      }),
    );
    p = await panel();
    expect(within(p).getByRole('heading', { name: 'Novembro de 2026' })).toBeInTheDocument();
  });

  it('lançados com data depois de hoje: o rótulo do bloco muda e o painel separa parcelas e recorrentes', async () => {
    const f = forecast({
      items: [item(1, { description: 'Curso de inglês', amountCents: 38_900 })],
      recurringCents: 38_900,
      scheduledCents: 31_290,
      forecastCents: 70_190,
      spentSoFarCents: 100_000,
      projectedTotalCents: 170_190,
    });
    const scheduled = [
      tx(5, {
        description: 'Seguro do carro',
        occurredOn: '2026-11-30',
        amountCents: 31_290,
        paymentMethod: 'credit',
        installment: { groupId: GROUP, number: 3, total: 10 },
      }),
    ];
    useApi({
      body: f,
      detailsBody: details(f, {
        spent: { count: 0, totalCents: 100_000, yourShareCents: null, truncated: false, items: [] },
        scheduled: {
          count: 1,
          totalCents: 31_290,
          yourShareCents: null,
          truncated: false,
          items: scheduled,
        },
      }),
      lists: { personal: [recurring(1)] },
    });
    const { user } = renderBlock();
    const region = await screen.findByRole('region', { name: 'Previsto do mês' });
    await within(region).findByText('Curso de inglês');
    expect(
      within(totals())
        .getAllByRole('term')
        .map((t) => t.textContent),
    ).toEqual(['Ainda vai cair · recorrentes e parcelas', 'Fim do mês com os recorrentes']);
    await user.click(
      within(region).getByRole('button', {
        name: named('Ainda vai cair · recorrentes e parcelas, R$ 701,90. Ver a conta completa'),
      }),
    );
    const p = await panel();
    const schedHeading = await within(p).findByRole('heading', {
      name: 'Lançados com data depois de hoje',
    });
    expect(sumRows(p)[1]).toBe('+ Ainda vai cair1 parcela e 1 recorrenteR$ 701,90');
    expect(plain(schedHeading.closest('section')?.textContent ?? '')).toContain(
      '1 parcela · R$ 312,90',
    );
    expect(rowNames(p, 'Lançados com data depois de hoje em novembro')).toEqual([
      '30 de novembro, Seguro do carro (3/10), R$ 312,90, Restaurantes, Nubank, Crédito',
    ]);
    const rec = within(p).getByRole('heading', { name: 'Recorrentes' }).closest('section');
    expect(plain(rec?.textContent ?? '')).toContain('Previsto');
    expect(plain(rec?.textContent ?? '')).toContain('1 recorrente · R$ 389,00');
  });

  it('casal: a conta em Casal | Sua metade e cada linha com quem pagou e a sua metade', async () => {
    const f = forecast({
      context: 'household',
      householdId: HOUSEHOLD_ID,
      items: [
        item(1, {
          context: 'household',
          householdId: HOUSEHOLD_ID,
          bank: null,
          description: 'Internet',
          amountCents: 11_999,
          yourShareCents: 6_000,
        }),
      ],
      recurringCents: 11_999,
      forecastCents: 11_999,
      spentSoFarCents: 32_990,
      projectedTotalCents: 44_989,
      yourShare: {
        recurringCents: 6_000,
        scheduledCents: 0,
        forecastCents: 6_000,
        spentSoFarCents: 16_495,
        projectedTotalCents: 22_495,
      },
    });
    const spent = [
      tx(3, {
        context: 'household',
        householdId: HOUSEHOLD_ID,
        bank: null,
        description: 'Máquina de lavar (4/10)',
        amountCents: 32_990,
        paidByUserId: LAURA_ID,
        yourShareCents: 16_495,
      }),
    ];
    useApi({
      body: f,
      detailsBody: details(f, {
        spent: {
          count: 1,
          totalCents: 32_990,
          yourShareCents: 16_495,
          truncated: false,
          items: spent,
        },
      }),
      lists: {
        household: [
          recurring(1, {
            context: 'household',
            householdId: HOUSEHOLD_ID,
            bank: null,
            paidByUserId: SANDRO_ID,
          }),
        ],
      },
    });
    const { user } = renderBlock({ ctx: HH, size: 'md' });
    await openFull(user);
    const p = await panel();
    expect(detailQueries[0]?.get('householdId')).toBe(HOUSEHOLD_ID);
    expect(within(p).getByText('Previsto do mês · Casal')).toBeInTheDocument();
    await within(p).findByRole('list', { name: 'Gasto até agora em novembro' });
    expect(
      within(p)
        .getAllByRole('columnheader')
        .map((c) => c.textContent),
    ).toEqual(['Casal', 'Sua metade']);
    expect(sumRows(p).slice(1)).toEqual([
      'Gasto até agora1 lançamentoR$ 329,90R$ 164,95',
      '+ Ainda vai cair1 recorrenteR$ 119,99R$ 60,00',
      '= Fim do mês com os recorrentesR$ 449,89R$ 224,95',
    ]);
    expect(rowNames(p, 'Gasto até agora em novembro')).toEqual([
      '10 de novembro, Máquina de lavar (4/10), R$ 329,90, Restaurantes, Laura pagou, Pix, sua metade R$ 164,95',
    ]);
    expect(within(p).getByText('Laura pagou')).toBeInTheDocument();
    expect(within(p).getByText('Você paga')).toBeInTheDocument();
    expect(plain(p.textContent)).toContain('sua metade R$ 60,00');
  });

  it('consolidado: "Com a sua parte do casal", a nota e o item do casal pela sua parte', async () => {
    const f = forecast({
      consolidated: true,
      items: [
        item(2, {
          context: 'household',
          householdId: HOUSEHOLD_ID,
          bank: null,
          description: 'Internet',
          amountCents: 11_990,
          yourShareCents: 5_995,
        }),
      ],
      recurringCents: 5_995,
      forecastCents: 5_995,
      spentSoFarCents: 16_495,
      projectedTotalCents: 22_490,
    });
    const spent = [
      tx(3, {
        context: 'household',
        householdId: HOUSEHOLD_ID,
        bank: null,
        paymentMethod: null,
        description: 'Máquina de lavar (4/10)',
        amountCents: 32_990,
        paidByUserId: LAURA_ID,
        yourShareCents: 16_495,
      }),
    ];
    useApi({
      body: f,
      detailsBody: details(f, {
        spent: {
          count: 1,
          totalCents: 16_495,
          yourShareCents: null,
          truncated: false,
          items: spent,
        },
      }),
      lists: {
        household: [recurring(2, { context: 'household', householdId: HOUSEHOLD_ID, bank: null })],
      },
    });
    const { user } = renderBlock({ consolidated: true });
    await openFull(user);
    const p = await panel();
    expect(detailQueries[0]?.get('consolidated')).toBe('true');
    expect(within(p).getByText('Previsto do mês · Com a sua parte do casal')).toBeInTheDocument();
    expect(
      within(p).getByText('Itens do casal entram pela sua parte (metade).'),
    ).toBeInTheDocument();
    await within(p).findByRole('list', { name: 'Gasto até agora em novembro' });
    expect(within(p).queryByRole('columnheader')).not.toBeInTheDocument();
    expect(rowNames(p, 'Gasto até agora em novembro')).toEqual([
      '10 de novembro, Máquina de lavar (4/10), R$ 164,95, Restaurantes, casal, sua parte',
    ]);
    expect(rowNames(p, 'Recorrentes que ainda vão cair em novembro')).toEqual([
      '30 de novembro, Internet, R$ 59,95, previsto, Assinaturas, casal, sua parte',
    ]);
    expect(within(p).getAllByText('Sua parte')).toHaveLength(2);
    expect(within(p).getByRole('link', { name: 'Ver em Lançamentos' })).toHaveAttribute(
      'href',
      '/lancamentos?escopo=pessoal&mes=2026-11&tipo=despesa&proximos=aberto&contexto=todos',
    );
  });

  it('mês que vem: "Já lançado", "ainda não começou" e o texto do mês futuro', async () => {
    const f = forecast({
      month: '2026-12',
      monthStatus: 'future',
      isPartialMonth: false,
      period: { from: '2026-12-01', to: '2026-12-31' },
      items: [item(1, { description: 'Academia', chargeOn: '2026-12-10', amountCents: 12_990 })],
      recurringCents: 12_990,
      forecastCents: 12_990,
      spentSoFarCents: 45_990,
      projectedTotalCents: 58_980,
    });
    const spent = [
      tx(1, {
        description: 'Geladeira (3/10)',
        occurredOn: '2026-12-01',
        amountCents: 45_990,
        installment: { groupId: GROUP, number: 3, total: 10 },
      }),
    ];
    useApi({
      body: f,
      detailsBody: details(f, {
        spent: {
          count: 1,
          totalCents: 45_990,
          yourShareCents: null,
          truncated: false,
          items: spent,
        },
      }),
      lists: { personal: [recurring(1)] },
    });
    const { user } = renderBlock({ month: '2026-12' });
    await openFull(user);
    const p = await screen.findByRole('dialog', { name: 'Dezembro de 2026' });
    expect(within(p).getByText('Mês que vem · ainda não começou')).toBeInTheDocument();
    await within(p).findByRole('list', { name: 'Já lançado em dezembro' });
    expect(sumRows(p)[0]).toBe('Já lançado1 lançamentoR$ 459,90');
    const text = plain(p.textContent);
    expect(text).toContain('Parcelas e lançamentos com data em dezembro.');
    expect(text).toContain('O app lança cada um sozinho, no dia.');
    expect(text).not.toContain('Gasto até agora');
  });

  it('lista cortada: "mostrando os N mais recentes · Ver em Lançamentos"', async () => {
    const { f, d } = personalScenario();
    useApi({
      body: f,
      detailsBody: { ...d, spent: { ...d.spent, count: 612, truncated: true } },
      lists: { personal: [recurring(1)] },
    });
    const { user } = renderBlock();
    await openFull(user);
    const p = await panel();
    const note = await within(p).findByText(/mostrando os 2 mais recentes/);
    expect(within(note).getByRole('link', { name: 'Ver em Lançamentos' })).toHaveAttribute(
      'href',
      expect.stringContaining('proximos=aberto'),
    );
    expect(sumRows(p)[0]).toBe('Gasto até agora612 lançamentosR$ 500,00');
  });

  it('tocar num lançamento ou num recorrente abre o editor por cima (o painel espera na URL)', async () => {
    const { f, d } = personalScenario();
    useApi({ body: f, detailsBody: d, lists: { personal: [recurring(1)] } });
    const { user, history } = renderBlock();
    await openFull(user);
    let p = await panel();
    await user.click(await within(p).findByRole('button', { name: /^5 de novembro, Mercado/ }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    const sp = new URLSearchParams(history.location.search);
    expect(sp.get('lancamento')).toBe(d.spent.items[1]?.id);
    expect(sp.get('previsto')).toBe('true');

    // Volta (como o "← Previsto do mês" do editor) e abre o recorrente.
    act(() => {
      history.push('/?previsto=true');
    });
    p = await panel();
    await user.click(await within(p).findByRole('button', { name: /^30 de novembro, Curso/ }));
    await waitFor(() => {
      expect(new URLSearchParams(history.location.search).get('editarRecorrente')).toBe(id(1));
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('recorrentes todos lançados, mas parcela com data depois de hoje: totais clicáveis e a linha dos lançados', async () => {
    const f = forecast({
      items: [],
      recurringCents: 0,
      scheduledCents: 31_290,
      forecastCents: 31_290,
      spentSoFarCents: 100_000,
      projectedTotalCents: 131_290,
    });
    const scheduled = [
      tx(5, {
        description: 'Seguro do carro (3/10)',
        occurredOn: '2026-11-30',
        amountCents: 31_290,
        installment: { groupId: GROUP, number: 3, total: 10 },
      }),
    ];
    useApi({
      body: f,
      detailsBody: details(f, {
        scheduled: {
          count: 1,
          totalCents: 31_290,
          yourShareCents: null,
          truncated: false,
          items: scheduled,
        },
      }),
      lists: { personal: [recurring(1)] },
    });
    const { user } = renderBlock();
    const region = await screen.findByRole('region', { name: 'Previsto do mês' });
    const line = await within(region).findByRole('button', {
      name: named('Lançados com data depois de hoje, R$ 312,90. Ver a conta completa'),
    });
    // Não é o vazio "já foram todos lançados": há o que cair (forecastCents > 0).
    expect(plain(region.textContent)).not.toContain('já foram todos lançados');
    expect(plain(region.textContent)).toContain('O que ainda vai cair em novembro');
    expect(
      within(totals())
        .getAllByRole('term')
        .map((t) => t.textContent),
    ).toEqual(['Ainda vai cair', 'Fim do mês com os recorrentes']);
    expect(
      within(region).getByRole('button', {
        name: named('Fim do mês com os recorrentes, R$ 1.312,90. Ver a conta completa'),
      }),
    ).toBeInTheDocument();
    expect(within(region).queryByRole('list')).not.toBeInTheDocument();

    await user.click(line);
    const p = await panel();
    expect(
      await within(p).findByRole('list', { name: 'Lançados com data depois de hoje em novembro' }),
    ).toBeInTheDocument();
    expect(sumRows(p)[1]).toBe('+ Ainda vai cair1 parcelaR$ 312,90');
    expect(within(p).queryByRole('heading', { name: 'Recorrentes' })).not.toBeInTheDocument();
  });

  it('nada mais a cair (forecastCents = 0): o vazio compacto continua', async () => {
    useApi({ body: forecast({ spentSoFarCents: 100_000 }), lists: { personal: [recurring(1)] } });
    renderBlock();
    expect(
      await screen.findByText('Os recorrentes de novembro já foram todos lançados.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('erro nas listas: a conta continua e "Tentar de novo" só nelas', async () => {
    const { f } = personalScenario();
    useApi({ body: f, detailsBody: 'error', lists: { personal: [recurring(1)] } });
    const { user } = renderBlock();
    await openFull(user);
    const p = await panel();
    const alert = await within(p).findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível carregar os lançamentos.');
    expect(within(alert).getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
    expect(sumRows(p)[2]).toBe('= Fim do mês com os recorrentesR$ 889,00');
  });
});
