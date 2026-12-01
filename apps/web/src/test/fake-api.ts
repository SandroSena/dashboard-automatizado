/**
 * API falsa em memória para testes de componente/integração (MSW) e stories: imita o contrato
 * de `@repo/shared` — listas com cursor, resumos do dashboard, orçamentos, casal (saldo, gastos
 * por pessoa, acertos, sair), tokens e exclusão de conta. Os números são calculados aqui só para
 * o teste ter respostas coerentes; no app, tudo isso vem do servidor.
 */
import {
  OAUTH_SCOPE_LABELS,
  oauthDecisionBodySchema,
  createCategoryBodySchema,
  createSettlementBodySchema,
  createTokenBodySchema,
  createRecurringBodySchema,
  previewRecurringBodySchema,
  createTransactionBodySchema,
  saveDashboardLayoutBodySchema,
  setStartingBalanceBodySchema,
  setBudgetBodySchema,
  updateCategoryBodySchema,
  updateRecurringBodySchema,
  updateTransactionBodySchema,
  type BalanceStatusDto,
  type BudgetDto,
  type BudgetVsActualDto,
  type CategoryDto,
  type CategoryRefDto,
  type DashboardLayout,
  type ConsolidatedDto,
  type DailyBreakdownDto,
  type HouseholdBalanceDto,
  type HouseholdMemberDto,
  type InstallmentPurchaseDto,
  type MeResponse,
  type MonthRangeDto,
  type MonthlySeriesDto,
  type OAuthConnectionDto,
  type OAuthDecisionBody,
  type OAuthRequestDto,
  type MonthStatus,
  type MonthlySummaryDto,
  type PersonalTokenDto,
  type RecurringDto,
  type RecurringForecastDetailsDto,
  type RecurringForecastDto,
  type SettlementDto,
  type SpendingByBankDto,
  type SpendingByCategoryDto,
  type SpendingByMemberDto,
  type StartingBalanceDto,
  type TransactionDto,
  type UpcomingInstallmentsDto,
  newWidgetIds,
  FORECAST_DETAILS_LIMIT,
  DEFAULT_HOUSEHOLD_LAYOUT,
  DEFAULT_PERSONAL_LAYOUT,
} from '@repo/shared';
import { http, HttpResponse, type HttpHandler } from 'msw';
import type { z } from 'zod';
import { addDays, addMonths, civilDateOf, monthOf, monthRange } from '@/lib/format';
import { recoversScenario } from './balance-status-fixtures';

// ─── Estado ───────────────────────────────────────────────────────────────────────────────

export interface FakeState {
  user: MeResponse | null;
  categories: CategoryDto[];
  transactions: TransactionDto[];
  budgets: BudgetDto[];
  settlements: SettlementDto[];
  /** Recorrentes (ADR 0027; despesas e receitas pessoais); datas recalculadas a cada resposta (`recurringView`). */
  recurring: RecurringDto[];
  tokens: PersonalTokenDto[];
  oauthRequests: Map<string, OAuthRequestDto>;
  connections: OAuthConnectionDto[];
  /** Decisões recebidas em `POST /api/oauth/requests/:id/decision`. */
  decisions: { id: string; body: OAuthDecisionBody }[];
  /** Rotas que devem falhar (prefixo de caminho → status). */
  failures: Map<string, number>;
  /** Layout do painel salvo por contexto ("personal" | "household:<id>"). */
  layouts: Map<string, { layout: DashboardLayout; updatedAt: string }>;
  /**
   * Resposta do Status financeiro (ADR 0028); `null` = o cenário padrão (negativo que volta ao
   * positivo). Os cenários ficam em `balance-status-fixtures.ts` (números prontos, como da API).
   */
  balanceStatus: BalanceStatusDto | null;
  /** Ponto de partida (Preferências). */
  startingBalance: StartingBalanceDto | null;
  /** Atraso artificial (ms) por resposta — para ver skeletons em stories. */
  delayMs: number;
  seq: number;
}

const uuid = (n: number, prefix = 'e') =>
  `0193a000-0000-7000-8000-${prefix.padEnd(4, '0')}${String(n).padStart(8, '0')}`;

export const fake: FakeState = {
  user: null,
  categories: [],
  transactions: [],
  budgets: [],
  settlements: [],
  recurring: [],
  tokens: [],
  oauthRequests: new Map(),
  connections: [],
  decisions: [],
  failures: new Map(),
  layouts: new Map(),
  balanceStatus: null,
  startingBalance: null,
  delayMs: 0,
  seq: 1,
};

const nextId = () => uuid(fake.seq++, 'f');

export const today = () => civilDateOf(new Date());
export const thisMonth = () => monthOf(today());
/** Posição do mês em relação a hoje (contrato `monthStatus`). */
const monthStatusOf = (month: string): MonthStatus =>
  month < thisMonth() ? 'past' : month === thisMonth() ? 'current' : 'future';

/** Dia `d` do mês `ym`, sem passar de hoje (mês corrente é contado até hoje). */
function dayOf(ym: string, d: number): string {
  const { to } = monthRange(ym);
  const last = ym === thisMonth() ? today() : to;
  const date = `${ym}-${String(d).padStart(2, '0')}`;
  return date > last ? last : date;
}

function category(
  id: string,
  name: string,
  kind: 'expense' | 'income',
  /** `null` = sem cor pronta; com `customColor` também `null` = "Sem cor" (Fase 5, opção C). */
  colorIndex: number | null,
  systemKey: string | null,
  householdId: string | null = null,
  customColor: string | null = null,
): CategoryDto {
  return {
    id,
    name,
    kind,
    systemKey,
    colorIndex,
    customColor,
    context: householdId ? 'household' : 'personal',
    householdId,
    aliases: [],
    archived: false,
    archivedAt: null,
  };
}

/** Categoria resumida (embutida em transações, orçamentos e agregações). */
function categoryRef(c: CategoryDto): CategoryRefDto {
  return {
    id: c.id,
    name: c.name,
    kind: c.kind,
    systemKey: c.systemKey,
    colorIndex: c.colorIndex,
    customColor: c.customColor,
  };
}

export const CAT = {
  housing: uuid(1, 'c'),
  groceries: uuid(2, 'c'),
  restaurants: uuid(3, 'c'),
  transport: uuid(4, 'c'),
  health: uuid(5, 'c'),
  leisure: uuid(6, 'c'),
  subscriptions: uuid(7, 'c'),
  other: uuid(8, 'c'),
  salary: uuid(9, 'c'),
  freelance: uuid(10, 'c'),
  hhGroceries: uuid(11, 'c'),
  hhHousing: uuid(12, 'c'),
  hhLeisure: uuid(13, 'c'),
  hhHome: uuid(14, 'c'),
  custom: uuid(15, 'c'),
  utilities: uuid(16, 'c'),
  shopping: uuid(17, 'c'),
  travel: uuid(18, 'c'),
  education: uuid(19, 'c'),
  gifts: uuid(20, 'c'),
  investmentIncome: uuid(21, 'c'),
  refund: uuid(22, 'c'),
  otherIncome: uuid(23, 'c'),
};

export interface SeedOptions {
  /** Sem nenhum lançamento/orçamento (estados vazios). */
  empty?: boolean;
  householdId?: string;
  sandroId: string;
  lauraId: string;
}

/** Recria o estado com os dados de exemplo (Sandro + Laura, mês corrente e anterior). */
export function seedFake({ empty = false, householdId, sandroId, lauraId }: SeedOptions): void {
  fake.seq = 1;
  fake.failures = new Map();
  fake.layouts = new Map();
  fake.balanceStatus = null;
  fake.startingBalance = null;
  fake.delayMs = 0;
  const hh = householdId ?? null;
  fake.categories = [
    // Mapa da Fase 5, opção C: 8 principais + 5 secundárias com cor (sem repetir);
    // "Outros" e "Outras receitas" nascem neutras.
    category(CAT.housing, 'Moradia', 'expense', 1, 'housing'),
    category(CAT.groceries, 'Mercado', 'expense', 2, 'groceries'),
    category(CAT.restaurants, 'Restaurantes', 'expense', 3, 'restaurants'),
    category(CAT.transport, 'Transporte', 'expense', 4, 'transport'),
    category(CAT.health, 'Saúde', 'expense', 5, 'health'),
    category(CAT.leisure, 'Lazer', 'expense', 6, 'leisure'),
    category(CAT.subscriptions, 'Assinaturas', 'expense', 7, 'subscriptions'),
    category(CAT.other, 'Outros', 'expense', null, 'other'),
    category(CAT.utilities, 'Contas da casa', 'expense', 8, 'utilities'),
    category(CAT.shopping, 'Compras', 'expense', 11, 'shopping'),
    category(CAT.travel, 'Viagem', 'expense', 12, 'travel'),
    category(CAT.education, 'Educação', 'expense', 14, 'education'),
    category(CAT.gifts, 'Presentes', 'expense', 16, 'gifts'),
    category(CAT.salary, 'Salário', 'income', 1, 'salary'),
    category(CAT.freelance, 'Freelance', 'income', 2, 'freelance'),
    category(CAT.investmentIncome, 'Rendimentos', 'income', 3, 'investment_income'),
    category(CAT.refund, 'Reembolso', 'income', 4, 'refund'),
    category(CAT.otherIncome, 'Outras receitas', 'income', null, 'other_income'),
    // Criada pelo usuário (sem chave padrão): dá para excluir.
    { ...category(CAT.custom, 'Pets', 'expense', 10, null), aliases: ['petshop'] },
    ...(hh
      ? [
          category(CAT.hhGroceries, 'Mercado', 'expense', 2, 'groceries', hh),
          category(CAT.hhHousing, 'Moradia', 'expense', 1, 'housing', hh),
          category(CAT.hhLeisure, 'Lazer', 'expense', 6, 'leisure', hh),
          category(CAT.hhHome, 'Casa', 'expense', null, 'home', hh),
        ]
      : []),
  ];
  fake.transactions = [];
  fake.budgets = [];
  fake.settlements = [];
  fake.recurring = [];
  fake.tokens = [
    {
      id: uuid(1, 'a'),
      name: 'Claude Code',
      prefix: 'fin_pat_ab12cd34',
      scopes: ['read', 'write'],
      createdAt: '2026-11-01T12:00:00.000Z',
      lastUsedAt: '2026-11-20T12:00:00.000Z',
      expiresAt: null,
      revokedAt: null,
    },
  ];
  fake.decisions = [];
  fake.oauthRequests = new Map([
    [OAUTH_REQUEST_ID, oauthRequest('claude')],
    [OAUTH_LOOPBACK_ID, oauthRequest('loopback')],
  ]);
  fake.connections = [
    {
      id: uuid(1, '0a'),
      clientName: 'Claude',
      redirectHost: 'claude.ai',
      kind: 'claude',
      scopes: ['read', 'write'],
      connectedAt: '2026-11-20T12:00:00.000Z',
      lastUsedAt: '2026-11-23T12:00:00.000Z',
    },
  ];
  if (empty) return;

  const m = thisMonth();
  const prev = addMonths(m, -1);
  const add = (
    t: Partial<TransactionDto> & Pick<TransactionDto, 'occurredOn' | 'description' | 'amountCents'>,
    catId: string,
  ) => {
    const c = fake.categories.find((x) => x.id === catId);
    if (!c) throw new Error(`categoria ${catId}`);
    fake.transactions.push({
      id: nextId(),
      context: c.context,
      householdId: c.householdId,
      type: c.kind,
      paymentMethod: 'credit',
      // Banco só no pessoal (o casal nunca tem).
      bank: c.context === 'personal' ? 'nubank' : null,
      category: categoryRef(c),
      paidByUserId: null,
      createdByUserId: sandroId,
      installment: null,
      recurringId: null,
      ...t,
    });
  };
  // Pessoal de Sandro — mês corrente.
  add(
    {
      occurredOn: dayOf(m, 1),
      description: 'Salário',
      amountCents: 1_100_000,
      paymentMethod: 'transfer',
    },
    CAT.salary,
  );
  add(
    {
      occurredOn: dayOf(m, 1),
      description: 'Aluguel',
      amountCents: 240_000,
      paymentMethod: 'pix',
      bank: 'itau',
    },
    CAT.housing,
  );
  add(
    { occurredOn: dayOf(m, 2), description: 'Pão de Açúcar', amountCents: 48_632 },
    CAT.groceries,
  );
  add({ occurredOn: dayOf(m, 3), description: 'iFood', amountCents: 4_590 }, CAT.restaurants);
  add(
    { occurredOn: dayOf(m, 3), description: 'Coco Bambu', amountCents: 75_000, bank: 'bradesco' },
    CAT.restaurants,
  );
  add({ occurredOn: dayOf(m, 4), description: 'Uber', amountCents: 4_200 }, CAT.transport);
  add(
    {
      occurredOn: dayOf(m, 4),
      description: 'Seguro do carro',
      amountCents: 31_290,
      installment: { groupId: uuid(1, 'b'), number: 3, total: 10 },
    },
    CAT.transport,
  );
  // Mês anterior.
  add(
    {
      occurredOn: dayOf(prev, 1),
      description: 'Salário',
      amountCents: 1_100_000,
      paymentMethod: 'transfer',
    },
    CAT.salary,
  );
  add(
    {
      occurredOn: dayOf(prev, 1),
      description: 'Aluguel',
      amountCents: 240_000,
      paymentMethod: 'pix',
    },
    CAT.housing,
  );
  // Lançamento de antes do campo Banco ("Sem banco").
  add(
    { occurredOn: dayOf(prev, 2), description: 'Mercado', amountCents: 50_000, bank: null },
    CAT.groceries,
  );
  add(
    {
      occurredOn: dayOf(prev, 4),
      description: 'Seguro do carro',
      amountCents: 31_290,
      installment: { groupId: uuid(1, 'b'), number: 2, total: 10 },
    },
    CAT.transport,
  );

  fake.budgets = [budget(CAT.restaurants, m, 70_000), budget(CAT.groceries, m, 150_000)];

  if (hh) {
    add(
      {
        occurredOn: dayOf(m, 2),
        description: 'Mercado Extra',
        amountCents: 31_870,
        paidByUserId: lauraId,
        createdByUserId: lauraId,
      },
      CAT.hhGroceries,
    );
    add(
      {
        occurredOn: dayOf(m, 1),
        description: 'Condomínio',
        amountCents: 118_000,
        paidByUserId: sandroId,
        paymentMethod: 'boleto',
      },
      CAT.hhHousing,
    );
    add(
      {
        occurredOn: dayOf(m, 3),
        description: 'Cinema',
        amountCents: 9_600,
        paidByUserId: sandroId,
      },
      CAT.hhLeisure,
    );
    fake.settlements = [
      {
        id: uuid(1, 'd'),
        householdId: hh,
        fromUserId: lauraId,
        toUserId: sandroId,
        amountCents: 10_000,
        settledOn: dayOf(prev, 10),
        note: 'Pix',
        createdByUserId: lauraId,
      },
    ];
  }
  // Por último: os ids dos lançamentos de exemplo não mudam.
  seedRecurring(sandroId, hh, lauraId);
}

export interface PurchaseOptions {
  description: string;
  /** Valor de cada parcela (a 1ª pode ter `firstCents` diferente). */
  installmentCents: number;
  firstCents?: number;
  count: number;
  /** Data da 1ª parcela (as outras, no mesmo dia dos meses seguintes). */
  firstDate: string;
  categoryId: string;
  /** No casal: quem pagou. */
  paidByUserId?: string;
  /** Números de parcela que não existem (excluídas). */
  skip?: readonly number[];
}

/**
 * Compra parcelada completa (todas as parcelas, inclusive as futuras), como a API cria ao
 * lançar "em N vezes". Devolve o `groupId`.
 */
/**
 * Destaques saíram do layout padrão (2026-11-29): os testes que olham esses blocos salvam um
 * painel com eles visíveis, como faria quem os mostra em "Editar painel". `householdId` também
 * liga os Destaques do casal.
 */
export function showHighlights(householdId?: string): void {
  const updatedAt = '2026-11-20T12:00:00.000Z';
  fake.layouts.set('personal', {
    updatedAt,
    layout: {
      version: 1,
      widgets: DEFAULT_PERSONAL_LAYOUT.map((w) => ({
        ...w,
        visible: w.visible || w.id === 'highlights',
      })),
    },
  });
  if (householdId) {
    fake.layouts.set(`household:${householdId}`, {
      updatedAt,
      layout: {
        version: 1,
        widgets: DEFAULT_HOUSEHOLD_LAYOUT.map((w) => ({
          ...w,
          visible: w.visible || w.id === 'household-highlights',
        })),
      },
    });
  }
}

export function addPurchase(o: PurchaseOptions): string {
  const c = fake.categories.find((x) => x.id === o.categoryId);
  if (!c) throw new Error(`categoria ${o.categoryId}`);
  const groupId = nextId();
  for (let i = 0; i < o.count; i += 1) {
    const number = i + 1;
    if (o.skip?.includes(number)) continue;
    fake.transactions.push({
      id: nextId(),
      context: c.context,
      householdId: c.householdId,
      type: 'expense',
      amountCents: i === 0 && o.firstCents !== undefined ? o.firstCents : o.installmentCents,
      occurredOn:
        i === 0 ? o.firstDate : `${addMonths(monthOf(o.firstDate), i)}-${o.firstDate.slice(8)}`,
      description: o.description,
      paymentMethod: 'credit',
      bank: c.context === 'personal' ? 'nubank' : null,
      category: categoryRef(c),
      paidByUserId: o.paidByUserId ?? null,
      createdByUserId: fake.user?.id ?? '',
      installment: { groupId, number, total: o.count },
      recurringId: null,
    });
  }
  return groupId;
}

/** A compra inteira, como `GET /api/transactions/installments/:groupId` (só para o teste). */
function purchaseOf(groupId: string): InstallmentPurchaseDto | undefined {
  const items = fake.transactions
    .filter((t) => t.installment?.groupId === groupId && visible(t))
    .sort((a, b) => (a.installment?.number ?? 0) - (b.installment?.number ?? 0));
  const [first] = items;
  if (!first?.installment) return undefined;
  const total = first.installment.total;
  const numbers = new Set(items.map((t) => t.installment?.number));
  const t0 = today();
  const status = (d: string): 'past' | 'today' | 'upcoming' =>
    d < t0 ? 'past' : d === t0 ? 'today' : 'upcoming';
  const totalCents = sum(items);
  const paidCents = sum(items.filter((t) => t.occurredOn <= t0));
  return {
    groupId,
    context: first.context,
    householdId: first.householdId,
    type: first.type,
    description: first.description.replace(/\s*\(\d+\/\d+\)\s*$/, ''),
    category: first.category,
    paymentMethod: first.paymentMethod,
    bank: first.bank,
    paidByUserId: first.paidByUserId,
    installmentTotal: total,
    missingNumbers: Array.from({ length: total }, (_, i) => i + 1).filter((n) => !numbers.has(n)),
    totalCents,
    paidCents,
    remainingCents: totalCents - paidCents,
    items: items.map((t) => ({
      id: t.id,
      number: t.installment?.number ?? 1,
      occurredOn: t.occurredOn,
      amountCents: t.amountCents,
      status: status(t.occurredOn),
      paidByUserId: t.paidByUserId,
    })),
  };
}

export const OAUTH_REQUEST_ID = 'pedido-claude-0123456789';
export const OAUTH_LOOPBACK_ID = 'pedido-local-0123456789';

function oauthRequest(kind: 'claude' | 'loopback'): OAuthRequestDto {
  return {
    id: kind === 'claude' ? OAUTH_REQUEST_ID : OAUTH_LOOPBACK_ID,
    client:
      kind === 'claude'
        ? { id: 'cliente-claude', name: 'Claude', uri: 'https://claude.ai' }
        : { id: 'cliente-local', name: null, uri: 'javascript:alert(1)' },
    redirect: kind === 'claude' ? { host: 'claude.ai', kind } : { host: '127.0.0.1:33418', kind },
    scopes: [
      { scope: 'mcp:read', label: OAUTH_SCOPE_LABELS['mcp:read'], required: true },
      { scope: 'mcp:write', label: OAUTH_SCOPE_LABELS['mcp:write'], required: false },
      { scope: 'offline_access', label: OAUTH_SCOPE_LABELS.offline_access, required: true },
    ],
    user: {
      displayName: fake.user?.displayName ?? 'Sandro',
      email: fake.user?.email ?? 'sandro@exemplo.com',
    },
    expiresAt: '2026-11-24T18:40:00.000Z',
  };
}

function budget(categoryId: string, month: string, amountCents: number): BudgetDto {
  const c = fake.categories.find((x) => x.id === categoryId);
  if (!c) throw new Error('categoria');
  return {
    id: nextId(),
    context: c.context,
    householdId: c.householdId,
    month,
    category: categoryRef(c),
    amountCents,
  };
}

// ─── Utilidades HTTP ─────────────────────────────────────────────────────────────────────

function problem(
  status: number,
  code: string,
  detail: string,
  extra: Record<string, unknown> = {},
) {
  return HttpResponse.json(
    { type: `urn:financas:problem:${code}`, title: 'Erro', status, code, detail, ...extra },
    { status, headers: { 'content-type': 'application/problem+json' } },
  );
}

const zodProblem = (error: z.ZodError) =>
  problem(400, 'validation_error', 'Dados inválidos', {
    errors: error.issues.map((i) => ({ path: `body.${i.path.join('.')}`, message: i.message })),
  });

async function guard(request: Request): Promise<Response | null> {
  if (fake.delayMs > 0) await new Promise((r) => setTimeout(r, fake.delayMs));
  const path = new URL(request.url).pathname;
  for (const [prefix, status] of fake.failures) {
    if (path.startsWith(prefix)) return problem(status, 'internal', 'Falha simulada');
  }
  if (!fake.user) return problem(401, 'unauthenticated', 'Faça login para continuar.');
  return null;
}

type Ctx = { context: 'personal' } | { context: 'household'; householdId: string };

function readCtx(sp: URLSearchParams): Ctx | Response {
  const context = sp.get('context') ?? 'personal';
  if (context === 'household') {
    const householdId = sp.get('householdId') ?? '';
    if (!fake.user?.households.some((h) => h.id === householdId)) {
      return problem(404, 'not_found', 'Casal não encontrado');
    }
    return { context: 'household', householdId };
  }
  return { context: 'personal' };
}

const inCtx = (t: { context: string; householdId: string | null }, ctx: Ctx) =>
  ctx.context === 'household'
    ? t.context === 'household' && t.householdId === ctx.householdId
    : t.context === 'personal';

const visible = (t: TransactionDto) =>
  t.context === 'personal' || fake.user?.households.some((h) => h.id === t.householdId) === true;

const householdOf = (id: string) => fake.user?.households.find((h) => h.id === id);

/** Janela do mês: corrente até hoje; o anterior no mesmo intervalo de dias. */
function window(month: string) {
  const range = monthRange(month);
  const partial = month === thisMonth();
  const to = partial ? today() : range.to;
  return { from: range.from, to, partial };
}

function prevWindow(month: string, partial: boolean) {
  const prev = addMonths(month, -1);
  const range = monthRange(prev);
  if (!partial) return { month: prev, ...range };
  const day = today().slice(8);
  const to = `${prev}-${day}` > range.to ? range.to : `${prev}-${day}`;
  return { month: prev, from: range.from, to };
}

const inRange = (d: string, r: { from: string; to: string }) => d >= r.from && d <= r.to;

/** Filtro `bank` (como a API): só pessoais; `none` = pessoais sem banco (nunca os do casal). */
const matchesBank = (
  t: { context: string; bank: TransactionDto['bank'] },
  bank: string | null,
): boolean =>
  !bank || (t.context === 'personal' && (bank === 'none' ? t.bank === null : t.bank === bank));
const sum = (xs: readonly TransactionDto[]) => xs.reduce((a, t) => a + t.amountCents, 0);

function totals(ctx: Ctx, r: { from: string; to: string }) {
  const items = fake.transactions.filter((t) => inCtx(t, ctx) && inRange(t.occurredOn, r));
  const incomeCents = sum(items.filter((t) => t.type === 'income'));
  const expenseCents = sum(items.filter((t) => t.type === 'expense'));
  const balanceCents = incomeCents - expenseCents;
  const incomeCount = items.filter((t) => t.type === 'income').length;
  return {
    incomeCents,
    expenseCents,
    balanceCents,
    savingsRate: incomeCents ? balanceCents / incomeCents : null,
    count: items.length,
    incomeCount,
    expenseCount: items.length - incomeCount,
  };
}

const ctxFields = (ctx: Ctx, month: string) => {
  const w = window(month);
  return {
    context: ctx.context,
    householdId: ctx.context === 'household' ? ctx.householdId : null,
    month,
    period: { from: w.from, to: w.to },
    isPartialMonth: w.partial,
    monthStatus: monthStatusOf(month),
  };
};

const ratio = (a: number, b: number) => (b === 0 ? null : (a - b) / b);

/** Régua do mês (mesma regra da API: margem de 5 p.p.; `none` fora do corrente ou sem receita). */
function paceOf(month: string, incomeCents: number, expenseCents: number) {
  const status = monthStatusOf(month);
  const days = Number(monthRange(month).to.slice(8));
  const elapsed = status === 'current' ? Number(today().slice(8)) : status === 'past' ? days : 0;
  const spentShare = incomeCents ? expenseCents / incomeCents : null;
  return {
    spentShare,
    monthShare: elapsed / days,
    elapsedDays: elapsed,
    daysInMonth: days,
    status:
      status !== 'current' || spentShare === null
        ? ('none' as const)
        : spentShare > elapsed / days + 0.05
          ? ('ahead' as const)
          : ('ok' as const),
  };
}

function series(ctx: Ctx, end: string, count: number): MonthlySeriesDto {
  const months = Array.from({ length: count }, (_, i) => addMonths(end, i - count + 1)).map(
    (month) => {
      const w = window(month);
      const t = totals(ctx, w);
      return {
        month,
        period: { from: w.from, to: w.to },
        monthStatus: monthStatusOf(month),
        incomeCents: t.incomeCents,
        expenseCents: t.expenseCents,
        balanceCents: t.balanceCents,
      };
    },
  );
  return {
    context: ctx.context,
    householdId: ctx.context === 'household' ? ctx.householdId : null,
    months,
  };
}

function byCategory(items: readonly TransactionDto[]) {
  const map = new Map<
    string,
    { category: TransactionDto['category']; totalCents: number; count: number }
  >();
  for (const t of items) {
    const e = map.get(t.category.id) ?? { category: t.category, totalCents: 0, count: 0 };
    e.totalCents += t.amountCents;
    e.count += 1;
    map.set(t.category.id, e);
  }
  const total = sum(items);
  return {
    totalCents: total,
    items: [...map.values()]
      .sort((a, b) => b.totalCents - a.totalCents)
      .map((e) => ({ ...e, share: total ? e.totalCents / total : 0 })),
  };
}

/**
 * Próximas parcelas: a partir da parcela mais recente de cada compra (só despesas), as que
 * faltam, uma por mês. No seed: "Seguro do carro" 3/10 → 7 parcelas de R$ 312,90 (R$ 2.190,30).
 */
function upcomingOf(ctx: Ctx): UpcomingInstallmentsDto {
  const latest = new Map<string, TransactionDto>();
  for (const t of fake.transactions) {
    if (!t.installment || t.type !== 'expense' || !inCtx(t, ctx)) continue;
    const prev = latest.get(t.installment.groupId);
    if (!prev?.installment || prev.installment.number < t.installment.number) {
      latest.set(t.installment.groupId, t);
    }
  }
  const all: UpcomingInstallmentsDto['items'] = [];
  // Parcelas futuras que já existem (compras completas, como a API cria).
  for (const t of fake.transactions) {
    if (!t.installment || t.type !== 'expense' || !inCtx(t, ctx) || t.occurredOn <= today()) {
      continue;
    }
    all.push({
      transactionId: t.id,
      groupId: t.installment.groupId,
      description: t.description,
      categoryId: t.category.id,
      amountCents: t.amountCents,
      date: t.occurredOn,
      installment: { number: t.installment.number, total: t.installment.total },
    });
  }
  // Dados antigos do seed (só algumas parcelas): as que faltam depois da mais recente.
  for (const t of latest.values()) {
    if (!t.installment) continue;
    const { number, total } = t.installment;
    for (let n = number + 1; n <= total; n += 1) {
      const date = `${addMonths(monthOf(t.occurredOn), n - number)}-${t.occurredOn.slice(8)}`;
      if (date <= today()) continue;
      all.push({
        transactionId: t.id,
        groupId: t.installment.groupId,
        description: t.description,
        categoryId: t.category.id,
        amountCents: t.amountCents,
        date,
        installment: { number: n, total },
      });
    }
  }
  all.sort((a, b) => a.date.localeCompare(b.date));
  const byMonth = new Map<string, number>();
  for (const i of all) {
    const m = monthOf(i.date);
    byMonth.set(m, (byMonth.get(m) ?? 0) + i.amountCents);
  }
  return {
    context: ctx.context,
    householdId: ctx.context === 'household' ? ctx.householdId : null,
    totalCents: all.reduce((a, i) => a + i.amountCents, 0),
    months: [...byMonth].slice(0, 12).map(([month, totalCents]) => ({ month, totalCents })),
    items: all.slice(0, 6),
  };
}

function balanceOf(householdId: string): HouseholdBalanceDto {
  const h = householdOf(householdId);
  const members = h?.members ?? [];
  // ADR 0024: o saldo conta só despesas com data até hoje.
  const expenses = fake.transactions.filter(
    (t) => t.context === 'household' && t.householdId === householdId && t.occurredOn <= today(),
  );
  const total = sum(expenses);
  const settlements = fake.settlements.filter((s) => s.householdId === householdId);
  const rows = members.map((m, i) => {
    const paidCents = sum(expenses.filter((t) => t.paidByUserId === m.userId));
    const shareCents = i === 0 ? Math.ceil(total / 2) : Math.floor(total / 2);
    const settlementsPaidCents = settlements
      .filter((s) => s.fromUserId === m.userId)
      .reduce((a, s) => a + s.amountCents, 0);
    const settlementsReceivedCents = settlements
      .filter((s) => s.toUserId === m.userId)
      .reduce((a, s) => a + s.amountCents, 0);
    return {
      userId: m.userId,
      displayName: m.displayName,
      joinOrder: m.joinOrder,
      isCurrentUser: m.isCurrentUser,
      former: m.former,
      paidCents,
      shareCents,
      settlementsPaidCents,
      settlementsReceivedCents,
      netCents: paidCents - shareCents + settlementsPaidCents - settlementsReceivedCents,
    };
  });
  const debtor = rows.find((r) => r.netCents < 0);
  const creditor = rows.find((r) => r.netCents > 0);
  const amountCents = debtor ? -debtor.netCents : 0;
  const self = fake.user?.id;
  return {
    householdId,
    status: amountCents === 0 ? 'settled' : 'owed',
    debtorUserId: amountCents ? (debtor?.userId ?? null) : null,
    creditorUserId: amountCents ? (creditor?.userId ?? null) : null,
    amountCents,
    viewerRole:
      amountCents === 0
        ? 'none'
        : debtor?.userId === self
          ? 'debtor'
          : creditor?.userId === self
            ? 'creditor'
            : 'none',
    since: null,
    members: rows,
  };
}

/** Todos os dias civis de `from` a `to` (inclusive). */
function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T12:00:00Z`);
  for (let iso = from; iso <= to;) {
    out.push(iso);
    d.setUTCDate(d.getUTCDate() + 1);
    iso = d.toISOString().slice(0, 10);
  }
  return out;
}

/**
 * Média por dia do mês anterior **inteiro** (total ÷ dias dele) e a variação da média atual
 * (P4): `null` no futuro (sem média atual), quando o mês anterior foi o 1º mês de uso no
 * contexto (nada lançado antes do dia 1 dele) ou sem despesa nele.
 */
function previousAverageOf(
  ctx: Ctx,
  month: string,
  expenseCents: number,
  elapsed: number,
): DailyBreakdownDto['previousAverage'] {
  if (elapsed === 0) return null;
  const prev = addMonths(month, -1);
  const range = monthRange(prev);
  // Mês anterior = 1º mês de uso no contexto (nada antes do dia 1 dele): não compara.
  if (!fake.transactions.some((t) => inCtx(t, ctx) && t.occurredOn < range.from)) return null;
  const prevDays = Number(range.to.slice(8));
  const prevExpense = sum(
    fake.transactions.filter(
      (t) => inCtx(t, ctx) && t.type === 'expense' && inRange(t.occurredOn, range),
    ),
  );
  const average = Math.round(prevExpense / prevDays);
  if (average === 0) return null;
  const change = Math.round(
    ((expenseCents * prevDays - prevExpense * elapsed) / (prevExpense * elapsed)) * 1000,
  );
  return {
    month: prev,
    averageDailyExpenseCents: average,
    changeRatio: change === 0 ? 0 : change / 1000,
  };
}

/**
 * `GET /api/dashboard/daily` (ADR 0025) — mesma regra da API: corrente até hoje, passado
 * inteiro, futuro só o já lançado; semanas de domingo a sábado cortadas no mês; estimativa só no
 * mês corrente a partir do dia 5 (média simples × dias do mês). Aqui só para os testes.
 */
export function dailyOf(ctx: Ctx, month: string): DailyBreakdownDto {
  const w = window(month);
  const status = monthStatusOf(month);
  const range = monthRange(month);
  const daysInMonth = Number(range.to.slice(8));
  const items = fake.transactions.filter((t) => inCtx(t, ctx) && inRange(t.occurredOn, w));
  let cumulative = 0;
  const days = daysBetween(w.from, w.to).map((date) => {
    const mine = items.filter((t) => t.occurredOn === date);
    const expenseCents = sum(mine.filter((t) => t.type === 'expense'));
    cumulative += expenseCents;
    return {
      date,
      incomeCents: sum(mine.filter((t) => t.type === 'income')),
      expenseCents,
      cumulativeExpenseCents: cumulative,
      count: mine.length,
    };
  });
  const incomeCents = days.reduce((a, d) => a + d.incomeCents, 0);
  const expenseCents = cumulative;
  const weeks: DailyBreakdownDto['weeks'] = [];
  let from = range.from;
  while (from <= range.to) {
    const weekday = new Date(`${from}T12:00:00Z`).getUTCDay();
    const sat = daysBetween(from, range.to)[6 - weekday] ?? range.to;
    const to = sat > range.to ? range.to : sat;
    const mine = days.filter((d) => d.date >= from && d.date <= to);
    weeks.push({
      index: weeks.length + 1,
      from,
      to,
      status: to < today() ? 'past' : from > today() ? 'future' : 'current',
      incomeCents: mine.reduce((a, d) => a + d.incomeCents, 0),
      expenseCents: mine.reduce((a, d) => a + d.expenseCents, 0),
    });
    from = daysBetween(to, range.to)[1] ?? `${range.to}~`;
  }
  let top: (typeof days)[number] | undefined;
  for (const d of days) if (d.expenseCents > (top?.expenseCents ?? 0)) top = d;
  const topDate = top?.date;
  const largest = top
    ? items
        .filter((t) => t.type === 'expense' && t.occurredOn === topDate)
        .sort((a, b) => b.amountCents - a.amountCents)[0]
    : undefined;
  const elapsed =
    status === 'current' ? Number(today().slice(8)) : status === 'past' ? daysInMonth : 0;
  const projection =
    status === 'current' && elapsed >= 5
      ? {
          expenseCents: Math.round((expenseCents * daysInMonth) / elapsed),
          method: 'daily-average' as const,
          basedOnDays: elapsed,
          exceedsIncome:
            ctx.context === 'household'
              ? null
              : Math.round((expenseCents * daysInMonth) / elapsed) > incomeCents,
        }
      : null;
  const h = ctx.context === 'household' ? householdOf(ctx.householdId) : undefined;
  return {
    ...ctxFields(ctx, month),
    today: today(),
    daysInMonth,
    elapsedDays: elapsed,
    incomeCents,
    expenseCents,
    days,
    weeks,
    topDay: top
      ? {
          date: top.date,
          expenseCents: top.expenseCents,
          largestExpense: largest
            ? {
                transactionId: largest.id,
                description: largest.description,
                amountCents: largest.amountCents,
                categoryId: largest.category.id,
              }
            : null,
        }
      : null,
    zeroExpenseDays: days.filter((d) => d.expenseCents === 0).length,
    averageDailyExpenseCents: elapsed > 0 ? Math.round(expenseCents / elapsed) : null,
    previousAverage: previousAverageOf(ctx, month, expenseCents, elapsed),
    projectionAvailableFrom: status === 'current' ? `${month}-05` : null,
    projection,
    ...(h
      ? {
          members: h.members.map((m) => ({
            userId: m.userId,
            weeks: weeks.map((wk) => ({
              index: wk.index,
              paidCents: sum(
                items.filter(
                  (t) =>
                    t.paidByUserId === m.userId && t.occurredOn >= wk.from && t.occurredOn <= wk.to,
                ),
              ),
            })),
          })),
        }
      : {}),
  };
}

function encodeCursor(offset: number) {
  return `o${String(offset)}`;
}

// ─── Recorrentes ──────────────────────────────────────────────────────────────────────────

/** Dia `day` do mês `ym`, ou o último dia se o mês for mais curto. */
export function chargeDay(ym: string, day: number): string {
  const last = Number(monthRange(ym).to.slice(8));
  return `${ym}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

/** As `n` próximas cobranças a partir de `from` (inclusive). */
function chargesFrom(from: string, day: number, n: number): string[] {
  const out: string[] = [];
  let ym = monthOf(from);
  while (out.length < n) {
    const d = chargeDay(ym, day);
    if (d >= from) out.push(d);
    ym = addMonths(ym, 1);
  }
  return out;
}

/** Próximas datas como a API: a partir de max(início, hoje, dia seguinte à última cobrança). */
export function recurringView(r: RecurringDto): RecurringDto {
  if (r.status === 'canceled') return { ...r, nextOccurrenceOn: null, nextOccurrences: [] };
  let from = r.startsOn > today() ? r.startsOn : today();
  if (r.lastOccurrenceOn && r.lastOccurrenceOn >= from) {
    from = chargesFrom(r.lastOccurrenceOn, r.dayOfMonth, 2)[1] ?? from;
  }
  // Mês já cobrado não cobra de novo.
  if (r.lastOccurrenceOn && monthOf(from) === monthOf(r.lastOccurrenceOn)) {
    from = `${addMonths(monthOf(from), 1)}-01`;
  }
  const next = chargesFrom(from, r.dayOfMonth, 3);
  return { ...r, nextOccurrenceOn: next[0] ?? null, nextOccurrences: next };
}

/** Última cobrança até hoje (para os exemplos que "já rodaram" alguns meses). */
function lastChargeUntilToday(day: number): string {
  const d = chargeDay(thisMonth(), day);
  return d <= today() ? d : chargeDay(addMonths(thisMonth(), -1), day);
}

export interface RecurringOptions {
  description: string;
  amountCents: number;
  categoryId: string;
  dayOfMonth: number;
  bank?: RecurringDto['bank'];
  paymentMethod?: RecurringDto['paymentMethod'];
  /** Padrão: 6 meses atrás. */
  startsOn?: string;
  generatedCount?: number;
  /** Casal: quem criou (e paga). */
  paidByUserId?: string | null;
  canceledAt?: string | null;
  createdByUserId?: string;
  /** Padrão `expense`; `income` só pessoal (categoria de receita). */
  type?: RecurringDto['type'];
}

/** Acrescenta um recorrente ao estado falso (testes e stories). */
export function addRecurring(o: RecurringOptions): RecurringDto {
  const c = fake.categories.find((x) => x.id === o.categoryId);
  if (!c) throw new Error(`categoria ${o.categoryId}`);
  const startsOn = o.startsOn ?? `${addMonths(thisMonth(), -6)}-01`;
  const generatedCount = o.generatedCount ?? (startsOn < today() ? 6 : 0);
  const household = c.context === 'household';
  const r: RecurringDto = recurringView({
    id: uuid(fake.seq++, 'ab'),
    context: c.context,
    householdId: c.householdId,
    type: o.type ?? 'expense',
    description: o.description,
    amountCents: o.amountCents,
    category: categoryRef(c),
    paymentMethod: o.paymentMethod === undefined ? 'credit' : o.paymentMethod,
    bank: household ? null : (o.bank ?? 'nubank'),
    dayOfMonth: o.dayOfMonth,
    startsOn,
    nextOccurrenceOn: null,
    nextOccurrences: [],
    lastOccurrenceOn: generatedCount > 0 ? lastChargeUntilToday(o.dayOfMonth) : null,
    generatedCount,
    status: o.canceledAt ? 'canceled' : 'active',
    canceledAt: o.canceledAt ?? null,
    createdByUserId: o.createdByUserId ?? fake.user?.id ?? '',
    paidByUserId: household ? (o.paidByUserId ?? o.createdByUserId ?? fake.user?.id ?? null) : null,
    createdAt: `${startsOn}T12:00:00.000Z`,
  });
  fake.recurring.push(r);
  return r;
}

/** Exemplos (folha de especificação): pessoais do Sandro e, com casal, os do casal. */
function seedRecurring(sandroId: string, hh: string | null, lauraId: string) {
  const base = { createdByUserId: sandroId };
  addRecurring({
    ...base,
    description: 'Netflix',
    amountCents: 5_590,
    categoryId: CAT.subscriptions,
    dayOfMonth: 12,
    generatedCount: 9,
  });
  addRecurring({
    ...base,
    description: 'Academia',
    amountCents: 12_990,
    categoryId: CAT.health,
    dayOfMonth: 10,
  });
  addRecurring({
    ...base,
    description: 'Curso de inglês',
    amountCents: 38_900,
    categoryId: CAT.education,
    dayOfMonth: 31,
    bank: 'itau',
    paymentMethod: 'pix',
  });
  addRecurring({
    ...base,
    description: 'Aulas de violão',
    amountCents: 18_000,
    categoryId: CAT.leisure,
    dayOfMonth: 5,
    bank: 'other',
    paymentMethod: 'pix',
    startsOn: `${addMonths(thisMonth(), 2)}-01`,
  });
  addRecurring({
    ...base,
    description: 'Revista digital',
    amountCents: 1_990,
    categoryId: CAT.subscriptions,
    dayOfMonth: 15,
    generatedCount: 4,
    canceledAt: `${addMonths(thisMonth(), -1)}-20T15:00:00.000Z`,
  });
  if (!hh) return;
  addRecurring({
    description: 'Aluguel',
    amountCents: 285_000,
    categoryId: CAT.hhHousing,
    dayOfMonth: 5,
    paymentMethod: 'pix',
    createdByUserId: sandroId,
    paidByUserId: sandroId,
  });
  addRecurring({
    description: 'Internet',
    amountCents: 11_990,
    categoryId: CAT.hhHome,
    dayOfMonth: 15,
    paymentMethod: 'debit',
    createdByUserId: lauraId,
    paidByUserId: lauraId,
  });
}

/** Recorrente visível a quem está na sessão (pessoal dele ou do casal ativo). */
const visibleRecurring = (r: RecurringDto) =>
  r.context === 'personal'
    ? r.createdByUserId === fake.user?.id
    : fake.user?.households.some((h) => h.id === r.householdId) === true;

/** Parte de quem vê numa cobrança do casal (como a API: centavo ímpar com quem criou). */
const recurringShare = (r: RecurringDto) =>
  r.createdByUserId === fake.user?.id
    ? r.amountCents - Math.floor(r.amountCents / 2)
    : Math.floor(r.amountCents / 2);

/**
 * "Previsto do mês" (ADR 0027) como a API: corrente = cobranças ainda não lançadas; futuro = as
 * do mês (início respeitado); passado = nenhuma. Gasto até agora com a regra do resumo.
 */
function forecastParts(ctx: Ctx, month: string, consolidated: boolean) {
  const status = monthStatusOf(month);
  const active = fake.recurring
    .filter(visibleRecurring)
    .map(recurringView)
    .filter((r) => r.status === 'active' && r.type === 'expense')
    .filter((r) => (consolidated ? true : inCtx(r, ctx)));
  const items: RecurringForecastDto['items'] =
    status === 'past'
      ? []
      : active
          .flatMap((r) => {
            const d = chargeDay(month, r.dayOfMonth);
            if (d < r.startsOn) return [];
            if (status === 'current' && (r.nextOccurrenceOn === null || d < r.nextOccurrenceOn)) {
              return [];
            }
            return [
              {
                recurringId: r.id,
                context: r.context,
                householdId: r.householdId,
                description: r.description,
                category: r.category,
                bank: r.bank,
                chargeOn: d,
                amountCents: r.amountCents,
                yourShareCents: r.context === 'household' ? recurringShare(r) : null,
              },
            ];
          })
          .sort((a, b) => a.chargeOn.localeCompare(b.chargeOn));
  const w = window(month);
  const range = monthRange(month);
  const hhId = fake.user?.households[0]?.id;
  const hhCtx: Ctx | null = hhId ? { context: 'household', householdId: hhId } : null;
  // Gasto: corrente = 1º..hoje; futuro/passado = o mês todo. Lançados com data futura no mês em
  // andamento ("Ainda vai cair" junto dos recorrentes; receitas nunca).
  const expensesIn = (c: Ctx, r: { from: string; to: string }) =>
    fake.transactions.filter(
      (t) => t.type === 'expense' && visible(t) && inCtx(t, c) && inRange(t.occurredOn, r),
    );
  const scheduledRange =
    status === 'current' && w.to < range.to ? { from: addDays(w.to, 1), to: range.to } : null;
  const partOf = (c: Ctx, r: { from: string; to: string } | null) => {
    const list = r ? expensesIn(c, r) : [];
    return { list, cents: sum(list), share: list.reduce((a, t) => a + txShare(t), 0) };
  };
  const pick = (r: { from: string; to: string } | null) => {
    if (consolidated) {
      const own = partOf({ context: 'personal' }, r);
      const hh = hhCtx ? partOf(hhCtx, r) : { list: [], cents: 0, share: 0 };
      return { list: [...own.list, ...hh.list], cents: own.cents + hh.share, share: 0 };
    }
    return partOf(ctx, r);
  };
  const spent = pick(w);
  const scheduled = pick(scheduledRange);
  const recurringCents = items.reduce(
    (a, i) => a + (consolidated && i.yourShareCents !== null ? i.yourShareCents : i.amountCents),
    0,
  );
  const shareRecurring = items.reduce((a, i) => a + (i.yourShareCents ?? 0), 0);
  const forecastCents = recurringCents + scheduled.cents;
  return {
    ...ctxFields(ctx, month),
    consolidated,
    items,
    recurringCents,
    scheduledCents: scheduled.cents,
    forecastCents,
    spentSoFarCents: spent.cents,
    projectedTotalCents: spent.cents + forecastCents,
    yourShare:
      ctx.context === 'household'
        ? {
            recurringCents: shareRecurring,
            scheduledCents: scheduled.share,
            forecastCents: shareRecurring + scheduled.share,
            spentSoFarCents: spent.share,
            projectedTotalCents: spent.share + shareRecurring + scheduled.share,
          }
        : null,
    lists: { spent: spent.list, scheduled: scheduled.list },
  };
}

/** Parte de quem vê numa despesa do casal (centavo ímpar com quem pagou); pessoal: `null`. */
function txShare(t: TransactionDto): number {
  if (t.context !== 'household') return 0;
  const half = Math.floor(t.amountCents / 2);
  return t.paidByUserId === fake.user?.id ? t.amountCents - half : half;
}

/** "Previsto do mês" (ADR 0027): o bloco, como a API. */
export function forecastOf(ctx: Ctx, month: string, consolidated: boolean): RecurringForecastDto {
  const dto: RecurringForecastDto & { lists?: unknown } = forecastParts(ctx, month, consolidated);
  delete dto.lists;
  return dto;
}

/** `recurring-forecast/details`: os mesmos totais + as listas (ordem por data, teto de 500). */
export function forecastDetailsOf(
  ctx: Ctx,
  month: string,
  consolidated: boolean,
): RecurringForecastDetailsDto {
  const { lists, items, ...totals } = forecastParts(ctx, month, consolidated);
  const couple = ctx.context === 'household';
  const row = (t: TransactionDto) => ({
    ...t,
    yourShareCents: t.context === 'household' ? txShare(t) : null,
  });
  const group = (list: TransactionDto[]) => {
    const sorted = [...list].sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
    const kept = sorted.slice(-FORECAST_DETAILS_LIMIT);
    return {
      count: list.length,
      totalCents: list.reduce(
        (a, t) => a + (consolidated && t.context === 'household' ? txShare(t) : t.amountCents),
        0,
      ),
      yourShareCents: couple ? list.reduce((a, t) => a + txShare(t), 0) : null,
      truncated: list.length > kept.length,
      items: kept.map(row),
    };
  };
  return {
    ...totals,
    spent: group(lists.spent),
    scheduled: group(lists.scheduled),
    recurring: {
      count: items.length,
      totalCents: totals.recurringCents,
      yourShareCents: couple ? (totals.yourShare?.recurringCents ?? 0) : null,
      truncated: false,
      items,
    },
  };
}

// ─── Handlers ────────────────────────────────────────────────────────────────────────────

const json = (body: unknown, status = 200) => HttpResponse.json(body as never, { status });

export const fakeHandlers: HttpHandler[] = [
  // Categorias
  http.get('*/api/categories', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const sp = new URL(request.url).searchParams;
    const ctx = readCtx(sp);
    if (ctx instanceof Response) return ctx;
    const includeArchived = sp.get('includeArchived') === 'true';
    const kind = sp.get('kind');
    return json({
      items: fake.categories.filter(
        (c) => inCtx(c, ctx) && (includeArchived || !c.archived) && (!kind || c.kind === kind),
      ),
    });
  }),
  http.post('*/api/categories', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const parsed = createCategoryBodySchema.safeParse(await request.json());
    if (!parsed.success) return zodProblem(parsed.error);
    const b = parsed.data;
    const taken = fake.categories.some(
      (x) =>
        x.name.toLowerCase() === b.name.toLowerCase() &&
        x.kind === b.kind &&
        x.householdId === (b.householdId ?? null),
    );
    if (taken) return problem(409, 'category_name_taken', 'Já existe uma categoria com esse nome.');
    const c = {
      ...category(
        nextId(),
        b.name,
        b.kind,
        b.colorIndex ?? null,
        null,
        b.householdId ?? null,
        b.customColor ?? null,
      ),
      aliases: b.aliases ?? [],
    };
    fake.categories.push(c);
    return json(c, 201);
  }),
  http.patch('*/api/categories/:id', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const parsed = updateCategoryBodySchema.safeParse(await request.json());
    if (!parsed.success) return zodProblem(parsed.error);
    const c = fake.categories.find((x) => x.id === params.id);
    if (!c) return problem(404, 'not_found', 'Categoria não encontrada');
    const { colorIndex, customColor, ...rest } = parsed.data;
    Object.assign(c, rest);
    // Mandar qualquer um dos dois substitui a cor inteira (o omitido vira `null`).
    if (colorIndex !== undefined || customColor !== undefined) {
      c.colorIndex = colorIndex ?? null;
      c.customColor = customColor ?? null;
    }
    return json(c);
  }),
  http.post('*/api/categories/:id/:action', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const c = fake.categories.find((x) => x.id === params.id);
    if (!c) return problem(404, 'not_found', 'Categoria não encontrada');
    c.archived = params.action === 'archive';
    c.archivedAt = c.archived ? new Date().toISOString() : null;
    return json(c);
  }),
  http.delete('*/api/categories/:id', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const c = fake.categories.find((x) => x.id === params.id);
    if (!c) return problem(404, 'not_found', 'Categoria não encontrada');
    if (c.systemKey)
      return problem(
        409,
        'category_is_default',
        'Categorias padrão não podem ser apagadas; arquive-a.',
      );
    if (fake.transactions.some((t) => t.category.id === c.id)) {
      return problem(
        409,
        'category_has_transactions',
        'Esta categoria tem lançamentos; arquive-a em vez de apagar.',
      );
    }
    if (fake.recurring.some((r) => r.category.id === c.id)) {
      return problem(
        409,
        'category_has_recurring',
        'Esta categoria é usada por um recorrente; arquive-a em vez de apagar.',
      );
    }
    fake.categories = fake.categories.filter((x) => x !== c);
    return new HttpResponse(null, { status: 204 });
  }),

  // Lançamentos
  http.get('*/api/transactions', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const sp = new URL(request.url).searchParams;
    const context = sp.get('context') ?? 'all';
    const householdId = sp.get('householdId');
    if (context === 'household' && !householdOf(householdId ?? '')) {
      return problem(404, 'not_found', 'Casal não encontrado');
    }
    const q = sp.get('q')?.toLocaleLowerCase('pt-BR');
    const items = fake.transactions
      .filter(visible)
      .filter((t) =>
        context === 'all'
          ? true
          : context === 'personal'
            ? t.context === 'personal'
            : t.householdId === householdId,
      )
      .filter((t) => !sp.get('from') || t.occurredOn >= (sp.get('from') ?? ''))
      .filter((t) => !sp.get('to') || t.occurredOn <= (sp.get('to') ?? ''))
      .filter((t) => !sp.get('categoryId') || t.category.id === sp.get('categoryId'))
      .filter((t) => !sp.get('type') || t.type === sp.get('type'))
      .filter((t) => !sp.get('paymentMethod') || t.paymentMethod === sp.get('paymentMethod'))
      .filter((t) => matchesBank(t, sp.get('bank')))
      .filter((t) => !sp.get('paidByUserId') || t.paidByUserId === sp.get('paidByUserId'))
      .filter((t) => sp.get('installments') !== 'only' || t.installment !== null)
      .filter((t) => !sp.get('recurringId') || t.recurringId === sp.get('recurringId'))
      .filter((t) => !q || t.description.toLocaleLowerCase('pt-BR').includes(q))
      .sort((a, b) =>
        a.occurredOn === b.occurredOn
          ? a.id < b.id
            ? 1
            : -1
          : a.occurredOn < b.occurredOn
            ? 1
            : -1,
      );
    const limit = Number(sp.get('limit') ?? '50');
    const offset = Number((sp.get('cursor') ?? 'o0').slice(1));
    const page = items.slice(offset, offset + limit);
    return json({
      items: page,
      nextCursor: offset + limit < items.length ? encodeCursor(offset + limit) : null,
    });
  }),
  // Compras parceladas agregadas (lista "Por compra"): uma linha por compra visível.
  http.get('*/api/transactions/installment-purchases', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const sp = new URL(request.url).searchParams;
    const context = sp.get('context') ?? 'all';
    const householdId = sp.get('householdId');
    if (context === 'household' && !householdOf(householdId ?? '')) {
      return problem(404, 'not_found', 'Casal não encontrado');
    }
    const from = sp.get('from');
    const to = sp.get('to');
    const q = sp.get('q')?.toLocaleLowerCase('pt-BR');
    const inPeriod = (d: string) => (!from || d >= from) && (!to || d <= to);
    const groups = [
      ...new Set(
        fake.transactions
          .filter(visible)
          .filter((t) =>
            context === 'all'
              ? true
              : context === 'personal'
                ? t.context === 'personal'
                : t.householdId === householdId,
          )
          .flatMap((t) => (t.installment ? [t.installment.groupId] : [])),
      ),
    ];
    const t0 = today();
    const summaries = groups
      .flatMap((g) => {
        const p = purchaseOf(g);
        return p ? [p] : [];
      })
      .filter((p) => !sp.get('categoryId') || p.category.id === sp.get('categoryId'))
      .filter((p) => !sp.get('paymentMethod') || p.paymentMethod === sp.get('paymentMethod'))
      .filter((p) => !sp.get('type') || p.type === sp.get('type'))
      .filter((p) => matchesBank(p, sp.get('bank')))
      .filter((p) => !q || p.description.toLocaleLowerCase('pt-BR').includes(q))
      .map((p) => {
        const { items, ...rest } = p;
        const first = items[0];
        const last = items[items.length - 1];
        return {
          ...rest,
          parcelCount: items.length,
          paidCount: items.filter((i) => i.occurredOn <= t0).length,
          firstDate: first?.occurredOn ?? t0,
          lastDate: last?.occurredOn ?? t0,
          periodItems: from || to ? items.filter((i) => inPeriod(i.occurredOn)) : [],
          next: items.find((i) => i.status === 'upcoming') ?? null,
        };
      })
      .filter((p) => (!from && !to) || p.periodItems.length > 0)
      .sort((a, b) => {
        const da = a.periodItems.at(-1)?.occurredOn ?? a.firstDate;
        const db = b.periodItems.at(-1)?.occurredOn ?? b.firstDate;
        return da === db ? (a.groupId < b.groupId ? 1 : -1) : da < db ? 1 : -1;
      });
    const limit = Number(sp.get('limit') ?? '20');
    const offset = Number((sp.get('cursor') ?? 'o0').slice(1));
    return json({
      items: summaries.slice(offset, offset + limit),
      nextCursor: offset + limit < summaries.length ? encodeCursor(offset + limit) : null,
      purchaseCount: summaries.length,
      remainingCentsTotal: summaries
        .filter((p) => p.type === 'expense')
        .reduce((a, p) => a + p.remainingCents, 0),
    });
  }),
  http.get('*/api/transactions/installments/:groupId', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const p = purchaseOf(String(params.groupId));
    return p ? json(p) : problem(404, 'not_found', 'Compra parcelada não encontrada');
  }),
  http.get('*/api/transactions/:id', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const t = fake.transactions.find((x) => x.id === params.id && visible(x));
    return t ? json(t) : problem(404, 'not_found', 'Lançamento não encontrado');
  }),
  http.post('*/api/transactions', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const parsed = createTransactionBodySchema.safeParse(await request.json());
    if (!parsed.success) return zodProblem(parsed.error);
    const b = parsed.data;
    const c = fake.categories.find((x) => x.id === b.categoryId);
    if (!c)
      return problem(400, 'validation_error', 'Categoria inválida', {
        errors: [{ path: 'body.categoryId', message: 'Categoria não encontrada' }],
      });
    const n = b.installments ?? 1;
    const groupId = n > 1 ? nextId() : null;
    const base = Math.floor(b.amountCents / n);
    const created: TransactionDto[] = Array.from({ length: n }, (_, i) => ({
      id: nextId(),
      context: b.context,
      householdId: b.context === 'household' ? (b.householdId ?? null) : null,
      type: b.type,
      amountCents: i === 0 ? b.amountCents - base * (n - 1) : base,
      occurredOn:
        i === 0 ? b.occurredOn : `${addMonths(monthOf(b.occurredOn), i)}-${b.occurredOn.slice(8)}`,
      description: b.description,
      paymentMethod: b.paymentMethod ?? null,
      bank: b.bank ?? null,
      category: categoryRef(c),
      paidByUserId: b.paidByUserId ?? null,
      createdByUserId: fake.user?.id ?? '',
      installment: groupId ? { groupId, number: i + 1, total: n } : null,
      recurringId: null,
    }));
    fake.transactions.push(...created);
    return json({ items: created }, 201);
  }),
  http.patch('*/api/transactions/:id', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const parsed = updateTransactionBodySchema.safeParse(await request.json());
    if (!parsed.success) return zodProblem(parsed.error);
    const t = fake.transactions.find((x) => x.id === params.id && visible(x));
    if (!t) return problem(404, 'not_found', 'Lançamento não encontrado');
    if (parsed.data.bank !== undefined && t.context === 'household') {
      return problem(422, 'household_has_no_bank', 'Lançamento do casal não tem banco', {
        errors: [{ path: 'body.bank', message: 'Lançamento do casal não tem banco' }],
      });
    }
    const { categoryId, scope: requested, ...rest } = parsed.data;
    // Como a API: não parcelado ignora o escopo; em lote, valor/data/tipo → 422 no `scope`.
    const scope = t.installment ? (requested ?? 'this') : 'this';
    if (
      scope !== 'this' &&
      (rest.type !== undefined || rest.amountCents !== undefined || rest.occurredOn !== undefined)
    ) {
      return problem(422, 'validation_failed', 'Dados inválidos', {
        errors: [
          {
            path: 'scope',
            message: 'Valor, data e tipo só podem ser alterados numa parcela por vez',
          },
        ],
      });
    }
    const inst = t.installment;
    const targets =
      scope === 'this' || !inst
        ? [t]
        : fake.transactions.filter(
            (x) =>
              x.installment?.groupId === inst.groupId &&
              visible(x) &&
              (scope === 'all' || x.installment.number >= inst.number),
          );
    const c = categoryId ? fake.categories.find((x) => x.id === categoryId) : undefined;
    for (const x of targets) {
      Object.assign(x, rest);
      if (c) x.category = categoryRef(c);
    }
    return json({ ...t, updatedCount: targets.length });
  }),
  http.delete('*/api/transactions/:id', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const t = fake.transactions.find((x) => x.id === params.id && visible(x));
    if (!t) return problem(404, 'not_found', 'Lançamento não encontrado');
    const scope = new URL(request.url).searchParams.get('scope') ?? 'this';
    const removed =
      scope === 'following' && t.installment
        ? fake.transactions.filter(
            (x) =>
              x.installment !== null &&
              x.installment.groupId === t.installment?.groupId &&
              x.installment.number >= t.installment.number,
          )
        : [t];
    fake.transactions = fake.transactions.filter((x) => !removed.includes(x));
    return json({ deletedIds: removed.map((x) => x.id) });
  }),

  // Recorrentes (ADR 0027)
  http.get('*/api/recurring', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const sp = new URL(request.url).searchParams;
    const context = sp.get('context') ?? 'all';
    const householdId = sp.get('householdId');
    const status = sp.get('status') ?? 'active';
    if (context === 'household' && !householdOf(householdId ?? '')) {
      return problem(404, 'not_found', 'Casal não encontrado');
    }
    const items = fake.recurring
      .filter(visibleRecurring)
      .filter((r) =>
        context === 'personal'
          ? r.context === 'personal'
          : context === 'household'
            ? r.householdId === householdId
            : true,
      )
      .filter((r) => status === 'all' || r.status === status)
      .map(recurringView);
    // Resumo como a API (ADR 0027): ativos já iniciados; metade por recorrente (ímpar com quem criou).
    // Só despesas no total; receitas (só pessoais) em `monthlyIncomeCents`.
    const started = items.filter((r) => r.status === 'active' && r.startsOn <= today());
    const counted = started.filter((r) => r.type === 'expense');
    const share = (r: (typeof items)[number]) =>
      r.createdByUserId === fake.user?.id
        ? r.amountCents - Math.floor(r.amountCents / 2)
        : Math.floor(r.amountCents / 2);
    const summary = {
      monthlyTotalCents: counted.reduce((s, r) => s + r.amountCents, 0),
      monthlyIncomeCents: started
        .filter((r) => r.type === 'income')
        .reduce((s, r) => s + r.amountCents, 0),
      yourShareCents: context === 'household' ? counted.reduce((s, r) => s + share(r), 0) : null,
    };
    return json({ items, summary });
  }),
  // Prévia (antes de /:id): as datas como a API, sem gravar. `generatesOnSave` = 1ª é hoje.
  http.post('*/api/recurring/preview', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const parsed = previewRecurringBodySchema.safeParse(await request.json());
    if (!parsed.success) return zodProblem(parsed.error);
    const b = parsed.data;
    const current = b.recurringId
      ? fake.recurring.find((x) => x.id === b.recurringId && visibleRecurring(x))
      : undefined;
    if (b.recurringId && !current) return problem(404, 'not_found', 'Recorrente não encontrado');
    if (current?.status === 'canceled') {
      return problem(409, 'recurring_canceled', 'Este recorrente foi cancelado.');
    }
    const view = recurringView({
      ...(current ?? {
        id: nextId(),
        context: 'personal',
        householdId: null,
        type: 'expense' as const,
        description: '',
        amountCents: 1,
        category: categoryRef(fake.categories[0] as CategoryDto),
        paymentMethod: null,
        bank: null,
        nextOccurrenceOn: null,
        nextOccurrences: [],
        lastOccurrenceOn: null,
        generatedCount: 0,
        status: 'active',
        canceledAt: null,
        createdByUserId: '',
        paidByUserId: null,
        createdAt: new Date().toISOString(),
        dayOfMonth: 1,
        startsOn: today(),
      }),
      ...(b.dayOfMonth !== undefined ? { dayOfMonth: b.dayOfMonth } : {}),
      ...(b.startsOn !== undefined ? { startsOn: b.startsOn } : {}),
    });
    const first = view.nextOccurrences[0] ?? today();
    return json({
      firstOccurrenceOn: first,
      nextOccurrences: view.nextOccurrences,
      generatesOnSave: first === today(),
    });
  }),
  http.get('*/api/recurring/:id', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const r = fake.recurring.find((x) => x.id === params.id && visibleRecurring(x));
    return r ? json(recurringView(r)) : problem(404, 'not_found', 'Recorrente não encontrado');
  }),
  http.post('*/api/recurring', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const parsed = createRecurringBodySchema.safeParse(await request.json());
    if (!parsed.success) return zodProblem(parsed.error);
    const b = parsed.data;
    const c = fake.categories.find((x) => x.id === b.categoryId);
    if (!c) return problem(404, 'not_found', 'Categoria não encontrada');
    const type = b.type ?? 'expense';
    if (c.kind !== type) {
      return problem(422, 'validation_failed', 'Dados inválidos', {
        errors: [
          {
            path: 'categoryId',
            message:
              type === 'expense'
                ? 'Recorrente de despesa precisa de uma categoria de despesa'
                : 'Recorrente de receita precisa de uma categoria de receita',
          },
        ],
      });
    }
    if (c.archived) {
      return problem(422, 'validation_failed', 'Dados inválidos', {
        errors: [{ path: 'categoryId', message: 'Categoria arquivada' }],
      });
    }
    const startsOn = b.startsOn ?? today();
    const r = recurringView({
      id: nextId(),
      context: b.context,
      householdId: b.context === 'household' ? (b.householdId ?? null) : null,
      type,
      description: b.description,
      amountCents: b.amountCents,
      category: categoryRef(c),
      paymentMethod: b.paymentMethod ?? null,
      bank: b.bank ?? null,
      dayOfMonth: b.dayOfMonth,
      startsOn,
      nextOccurrenceOn: null,
      nextOccurrences: [],
      lastOccurrenceOn: null,
      generatedCount: 0,
      status: 'active',
      canceledAt: null,
      createdByUserId: fake.user?.id ?? '',
      paidByUserId: b.context === 'household' ? (fake.user?.id ?? null) : null,
      createdAt: new Date().toISOString(),
    });
    const generated: TransactionDto[] = [];
    // Cobrança de hoje sai já na criação (como a API).
    if (r.nextOccurrenceOn === today()) {
      const t: TransactionDto = {
        id: nextId(),
        context: r.context,
        householdId: r.householdId,
        type: r.type,
        amountCents: r.amountCents,
        occurredOn: today(),
        description: r.description,
        paymentMethod: r.paymentMethod,
        bank: r.bank,
        category: r.category,
        paidByUserId: r.paidByUserId,
        createdByUserId: r.createdByUserId,
        installment: null,
        recurringId: r.id,
      };
      fake.transactions.push(t);
      generated.push(t);
      r.lastOccurrenceOn = today();
      r.generatedCount = 1;
    }
    const saved = recurringView(r);
    fake.recurring.push(saved);
    return json({ recurring: saved, generated }, 201);
  }),
  http.patch('*/api/recurring/:id', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const parsed = updateRecurringBodySchema.safeParse(await request.json());
    if (!parsed.success) return zodProblem(parsed.error);
    const r = fake.recurring.find((x) => x.id === params.id && visibleRecurring(x));
    if (!r) return problem(404, 'not_found', 'Recorrente não encontrado');
    if (r.status === 'canceled') {
      return problem(
        409,
        'recurring_canceled',
        'Este recorrente foi cancelado e não pode mais ser alterado.',
      );
    }
    const { categoryId, startsOn, type, ...rest } = parsed.data;
    if (type !== undefined && type !== r.type) {
      return problem(422, 'validation_failed', 'Dados inválidos', {
        errors: [
          {
            path: 'type',
            message:
              'O tipo do recorrente (despesa ou receita) não muda depois de criado: cancele e crie outro',
          },
        ],
      });
    }
    if (startsOn !== undefined && startsOn !== r.startsOn && r.lastOccurrenceOn !== null) {
      return problem(422, 'validation_failed', 'Dados inválidos', {
        errors: [
          { path: 'startsOn', message: 'O início não muda depois do primeiro lançamento gerado' },
        ],
      });
    }
    if (categoryId) {
      const c = fake.categories.find((x) => x.id === categoryId);
      if (!c) return problem(404, 'not_found', 'Categoria não encontrada');
      if (c.kind !== r.type) {
        return problem(422, 'validation_failed', 'Dados inválidos', {
          errors: [{ path: 'categoryId', message: 'Categoria de outro tipo' }],
        });
      }
      r.category = categoryRef(c);
    }
    Object.assign(r, rest, startsOn !== undefined ? { startsOn } : {});
    const saved = recurringView(r);
    Object.assign(r, saved);
    return json({ recurring: saved, generated: [] });
  }),
  http.post('*/api/recurring/:id/cancel', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const r = fake.recurring.find((x) => x.id === params.id && visibleRecurring(x));
    if (!r) return problem(404, 'not_found', 'Recorrente não encontrado');
    if (r.status !== 'canceled') {
      r.status = 'canceled';
      r.canceledAt = new Date().toISOString();
    }
    const saved = recurringView(r);
    Object.assign(r, saved);
    return json(saved);
  }),

  // Layout do painel (por contexto) e próximas parcelas — antes da rota genérica do dashboard.
  http.get('*/api/dashboard/layout', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const ctx = readCtx(new URL(request.url).searchParams);
    if (ctx instanceof Response) return ctx;
    const key = ctx.context === 'household' ? `household:${ctx.householdId}` : 'personal';
    const stored = fake.layouts.get(key);
    return json({
      context: ctx.context,
      householdId: ctx.context === 'household' ? ctx.householdId : null,
      layout: stored?.layout ?? null,
      updatedAt: stored?.updatedAt ?? null,
      newWidgetIds: newWidgetIds(ctx.context, stored?.layout ?? null),
    });
  }),
  http.put('*/api/dashboard/layout', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const parsed = saveDashboardLayoutBodySchema.safeParse(await request.json());
    if (!parsed.success) return zodProblem(parsed.error);
    const { context, householdId, layout } = parsed.data;
    const key = context === 'household' ? `household:${householdId ?? ''}` : 'personal';
    const updatedAt = new Date().toISOString();
    fake.layouts.set(key, { layout, updatedAt });
    return json({
      context,
      householdId: context === 'household' ? (householdId ?? null) : null,
      layout,
      updatedAt,
      newWidgetIds: newWidgetIds(context, layout),
    });
  }),
  http.get('*/api/dashboard/recurring-forecast', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const sp = new URL(request.url).searchParams;
    const ctx = readCtx(sp);
    if (ctx instanceof Response) return ctx;
    const consolidated = sp.get('consolidated') === 'true';
    return json(forecastOf(ctx, sp.get('month') ?? thisMonth(), consolidated));
  }),
  http.get('*/api/dashboard/recurring-forecast/details', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const sp = new URL(request.url).searchParams;
    const ctx = readCtx(sp);
    if (ctx instanceof Response) return ctx;
    const consolidated = sp.get('consolidated') === 'true';
    return json(forecastDetailsOf(ctx, sp.get('month') ?? thisMonth(), consolidated));
  }),
  http.get('*/api/dashboard/upcoming-installments', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const ctx = readCtx(new URL(request.url).searchParams);
    if (ctx instanceof Response) return ctx;
    return json(upcomingOf(ctx));
  }),

  http.get('*/api/dashboard/month-range', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const sp = new URL(request.url).searchParams;
    const raw = sp.get('context');
    const context: MonthRangeDto['context'] =
      raw === 'personal' || raw === 'household' ? raw : 'all';
    const householdId = sp.get('householdId');
    if (context === 'household' && !householdOf(householdId ?? '')) {
      return problem(404, 'not_found', 'Casal não encontrado');
    }
    const months = fake.transactions
      .filter(visible)
      .filter((t) =>
        context === 'all'
          ? true
          : context === 'personal'
            ? t.context === 'personal'
            : t.householdId === householdId,
      )
      .map((t) => monthOf(t.occurredOn))
      .sort();
    const current = thisMonth();
    const last = months[months.length - 1] ?? null;
    const cap = addMonths(current, 24);
    const max = last && last > current ? (last > cap ? cap : last) : current;
    const body: MonthRangeDto = {
      context,
      householdId: context === 'household' ? householdId : null,
      currentMonth: current,
      firstMonth: months[0] ?? null,
      lastMonth: last,
      maxSelectableMonth: max,
    };
    return json(body);
  }),

  // Status financeiro (ADR 0028) — antes do genérico `dashboard/:kind`.
  http.get('*/api/dashboard/balance-status', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    return json(fake.balanceStatus ?? recoversScenario());
  }),
  http.get('*/api/me/starting-balance', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    return json({ startingBalance: fake.startingBalance });
  }),
  http.put('*/api/me/starting-balance', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const parsed = setStartingBalanceBodySchema.safeParse(await request.json());
    if (!parsed.success) return problem(422, 'validation_error', 'Dados inválidos');
    if (parsed.data.date > today()) {
      return problem(422, 'validation_error', 'Dados inválidos', {
        errors: [{ path: 'date', message: 'O ponto de partida não pode ser uma data futura' }],
      });
    }
    fake.startingBalance = { ...parsed.data, updatedAt: new Date().toISOString() };
    return json({ startingBalance: fake.startingBalance });
  }),
  http.delete('*/api/me/starting-balance', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    fake.startingBalance = null;
    return new HttpResponse(null, { status: 204 });
  }),

  // Dashboard
  http.get('*/api/dashboard/:kind', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const sp = new URL(request.url).searchParams;
    const month = sp.get('month') ?? thisMonth();
    const kind = String(params.kind);
    if (kind === 'consolidated') {
      const w = window(month);
      const personal = fake.transactions.filter(
        (t) => t.context === 'personal' && inRange(t.occurredOn, w),
      );
      const hhExpenses = fake.transactions.filter(
        (t) => t.context === 'household' && visible(t) && inRange(t.occurredOn, w),
      );
      const income = sum(personal.filter((t) => t.type === 'income'));
      const personalExpenseCents = sum(personal.filter((t) => t.type === 'expense'));
      const householdShareCents = Math.floor(sum(hhExpenses) / 2);
      const map = new Map<string, ConsolidatedDto['items'][number]>();
      for (const t of [...personal.filter((x) => x.type === 'expense'), ...hhExpenses]) {
        const key = t.category.systemKey ?? `category:${t.category.id}`;
        const e = map.get(key) ?? {
          key,
          systemKey: t.category.systemKey,
          name: t.category.name,
          colorIndex: t.category.colorIndex,
          customColor: t.category.customColor,
          origin: t.category.systemKey
            ? 'shared_key'
            : t.context === 'household'
              ? 'household'
              : 'personal',
          personalCents: 0,
          householdShareCents: 0,
          totalCents: 0,
          share: 0,
        };
        if (t.context === 'household') e.householdShareCents += Math.floor(t.amountCents / 2);
        else e.personalCents += t.amountCents;
        e.totalCents = e.personalCents + e.householdShareCents;
        map.set(key, e);
      }
      const total = personalExpenseCents + householdShareCents;
      const body: ConsolidatedDto = {
        month,
        period: { from: w.from, to: w.to },
        isPartialMonth: w.partial,
        monthStatus: monthStatusOf(month),
        incomeCents: income,
        personalExpenseCents,
        householdShareCents,
        totalExpenseCents: total,
        balanceCents: income - total,
        households: (fake.user?.households ?? []).map((h) => ({
          householdId: h.id,
          householdName: h.name,
          shareCents: householdShareCents,
        })),
        items: [...map.values()]
          .sort((a, b) => b.totalCents - a.totalCents)
          .map((e) => ({ ...e, share: total ? e.totalCents / total : 0 })),
        // Régua com a minha parte do casal: gasto = pessoais + parte do casal; receita = pessoais.
        pace: paceOf(month, income, total),
      };
      return json(body);
    }
    const ctx = readCtx(sp);
    if (ctx instanceof Response) return ctx;
    const w = window(month);
    switch (kind) {
      case 'summary': {
        const cur = totals(ctx, w);
        const pw = prevWindow(month, w.partial);
        const prev = totals(ctx, pw);
        const body: MonthlySummaryDto = {
          ...ctxFields(ctx, month),
          ...cur,
          previous: {
            ...prev,
            month: pw.month,
            period: { from: pw.from, to: pw.to },
            hasTransactions: totals(ctx, { ...monthRange(pw.month) }).count > 0,
          },
          // Régua do mês: regra real na API (5 p.p.); aqui só o formato.
          pace: paceOf(month, cur.incomeCents, cur.expenseCents),
          change: {
            incomeCents: cur.incomeCents - prev.incomeCents,
            expenseCents: cur.expenseCents - prev.expenseCents,
            balanceCents: cur.balanceCents - prev.balanceCents,
            incomeRatio: ratio(cur.incomeCents, prev.incomeCents),
            expenseRatio: ratio(cur.expenseCents, prev.expenseCents),
          },
        };
        return json(body);
      }
      case 'spending-by-category': {
        const items = fake.transactions.filter(
          (t) => inCtx(t, ctx) && t.type === 'expense' && inRange(t.occurredOn, w),
        );
        const body: SpendingByCategoryDto = { ...ctxFields(ctx, month), ...byCategory(items) };
        return json(body);
      }
      case 'spending-by-bank': {
        if (ctx.context !== 'personal') {
          return problem(400, 'validation_error', 'O casal não tem banco');
        }
        const items = fake.transactions.filter(
          (t) => t.context === 'personal' && t.type === 'expense' && inRange(t.occurredOn, w),
        );
        const total = sum(items);
        const groups = new Map<TransactionDto['bank'], { totalCents: number; count: number }>();
        for (const t of items) {
          const g = groups.get(t.bank) ?? { totalCents: 0, count: 0 };
          g.totalCents += t.amountCents;
          g.count += 1;
          groups.set(t.bank, g);
        }
        const body: SpendingByBankDto = {
          ...ctxFields(ctx, month),
          totalCents: total,
          items: [...groups.entries()]
            .map(([bank, g]) => ({ bank, ...g, share: total ? g.totalCents / total : 0 }))
            .sort((a, b) => b.totalCents - a.totalCents),
        };
        return json(body);
      }
      case 'daily':
        return json(dailyOf(ctx, month));
      case 'evolution':
        return json(series(ctx, month, 12));
      case 'cash-flow':
        return json(series(ctx, month, 6));
      case 'top-expenses': {
        const limit = Number(sp.get('limit') ?? '5');
        const items = fake.transactions
          .filter((t) => inCtx(t, ctx) && t.type === 'expense' && inRange(t.occurredOn, w))
          .sort((a, b) => b.amountCents - a.amountCents)
          .slice(0, limit);
        return json({ ...ctxFields(ctx, month), items });
      }
      case 'budget-vs-actual': {
        const items = fake.budgets
          .filter((b) => inCtx(b, ctx) && b.month === month)
          .map((b) => {
            const spentCents = sum(
              fake.transactions.filter(
                (t) =>
                  inCtx(t, ctx) &&
                  t.type === 'expense' &&
                  t.category.id === b.category.id &&
                  inRange(t.occurredOn, w),
              ),
            );
            const r = spentCents / b.amountCents;
            return {
              budgetId: b.id,
              category: b.category,
              budgetCents: b.amountCents,
              spentCents,
              remainingCents: b.amountCents - spentCents,
              ratio: r,
              status: r > 1 ? ('over' as const) : r >= 0.8 ? ('warning' as const) : ('ok' as const),
            };
          })
          .sort((a, b) => b.ratio - a.ratio);
        const body: BudgetVsActualDto = {
          ...ctxFields(ctx, month),
          totals: {
            budgetCents: items.reduce((a, i) => a + i.budgetCents, 0),
            spentCents: items.reduce((a, i) => a + i.spentCents, 0),
          },
          items,
        };
        return json(body);
      }
      default:
        return problem(404, 'not_found', 'Rota desconhecida');
    }
  }),

  // Orçamentos
  http.get('*/api/budgets', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const sp = new URL(request.url).searchParams;
    const ctx = readCtx(sp);
    if (ctx instanceof Response) return ctx;
    const month = sp.get('month') ?? thisMonth();
    return json({ month, items: fake.budgets.filter((b) => inCtx(b, ctx) && b.month === month) });
  }),
  http.put('*/api/budgets', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const parsed = setBudgetBodySchema.safeParse(await request.json());
    if (!parsed.success) return zodProblem(parsed.error);
    const b = parsed.data;
    const existing = fake.budgets.find(
      (x) => x.category.id === b.categoryId && x.month === b.month,
    );
    if (existing) {
      existing.amountCents = b.amountCents;
      return json(existing);
    }
    const created = budget(b.categoryId, b.month, b.amountCents);
    fake.budgets.push(created);
    return json(created);
  }),
  http.delete('*/api/budgets/:id', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    fake.budgets = fake.budgets.filter((b) => b.id !== params.id);
    return new HttpResponse(null, { status: 204 });
  }),

  // Casal
  http.post('*/api/households', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const body = (await request.json()) as { name: string };
    const user = fake.user;
    if (!user) return problem(401, 'unauthenticated', 'Faça login');
    if (user.households.length > 0)
      return problem(409, 'already_in_household', 'Você já está em um casal.');
    const id = nextId();
    const member: HouseholdMemberDto = {
      userId: user.id,
      displayName: user.displayName,
      role: 'owner',
      joinedAt: new Date().toISOString(),
      joinOrder: 1,
      isCurrentUser: true,
      former: false,
      leftAt: null,
      avatarUrl: null,
    };
    const household = { id, name: body.name, role: 'owner' as const, members: [member] };
    fake.user = { ...user, households: [household] };
    fake.categories.push(category(nextId(), 'Mercado', 'expense', 2, 'groceries', id));
    return json(household, 201);
  }),
  http.post('*/api/households/:id/invites', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    if (!householdOf(String(params.id))) return problem(404, 'not_found', 'Casal não encontrado');
    const token = `convite-${String(fake.seq++)}-abcdefghijklmnop`;
    return json(
      {
        id: nextId(),
        token,
        url: `http://localhost:5173/convite#${token}`,
        expiresAt: '2026-12-01T15:00:00.000Z',
      },
      201,
    );
  }),
  http.get('*/api/households/:id/balance', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const id = String(params.id);
    if (!householdOf(id)) return problem(404, 'not_found', 'Casal não encontrado');
    return json(balanceOf(id));
  }),
  http.get('*/api/households/:id/spending-by-member', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const id = String(params.id);
    const h = householdOf(id);
    if (!h) return problem(404, 'not_found', 'Casal não encontrado');
    const sp = new URL(request.url).searchParams;
    const from = sp.get('from') ?? thisMonth();
    const to = sp.get('to') ?? thisMonth();
    const categoryId = sp.get('categoryId');
    const range = { from: monthRange(from).from, to: window(to).to };
    const items = fake.transactions.filter(
      (t) =>
        t.householdId === id &&
        inRange(t.occurredOn, range) &&
        (!categoryId || t.category.id === categoryId),
    );
    const total = sum(items);
    const paid = (xs: readonly TransactionDto[]) =>
      h.members.map((m) => ({
        userId: m.userId,
        paidCents: sum(xs.filter((t) => t.paidByUserId === m.userId)),
      }));
    const months: string[] = [];
    for (let m = from; m <= to; m = addMonths(m, 1)) months.push(m);
    const cats = byCategory(items).items;
    const body: SpendingByMemberDto = {
      householdId: id,
      from,
      to,
      period: range,
      totalCents: total,
      count: items.length,
      members: h.members.map((m) => {
        const mine = items.filter((t) => t.paidByUserId === m.userId);
        return {
          userId: m.userId,
          displayName: m.displayName,
          joinOrder: m.joinOrder,
          isCurrentUser: m.isCurrentUser,
          former: m.former,
          paidCents: sum(mine),
          share: total ? sum(mine) / total : 0,
          count: mine.length,
        };
      }),
      byCategory: cats.map((c) => ({
        category: c.category,
        totalCents: c.totalCents,
        members: paid(items.filter((t) => t.category.id === c.category.id)),
      })),
      byMonth: months.map((m) => {
        const xs = items.filter((t) => monthOf(t.occurredOn) === m);
        return { month: m, monthStatus: monthStatusOf(m), totalCents: sum(xs), members: paid(xs) };
      }),
    };
    return json(body);
  }),
  http.get('*/api/households/:id/settlements', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const id = String(params.id);
    if (!householdOf(id)) return problem(404, 'not_found', 'Casal não encontrado');
    return json({
      items: fake.settlements
        .filter((s) => s.householdId === id)
        .sort((a, b) => (a.settledOn < b.settledOn ? 1 : -1)),
    });
  }),
  http.post('*/api/households/:id/settlements', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const parsed = createSettlementBodySchema.safeParse(await request.json());
    if (!parsed.success) return zodProblem(parsed.error);
    const s: SettlementDto = {
      id: nextId(),
      householdId: String(params.id),
      ...parsed.data,
      note: parsed.data.note ?? null,
      createdByUserId: fake.user?.id ?? '',
    };
    fake.settlements.push(s);
    return json(s, 201);
  }),
  http.delete('*/api/households/:id/settlements/:sid', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    fake.settlements = fake.settlements.filter((s) => s.id !== params.sid);
    return new HttpResponse(null, { status: 204 });
  }),
  http.post('*/api/households/:id/leave', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const id = String(params.id);
    const future = fake.transactions.filter(
      (t) => t.context === 'household' && t.householdId === id && t.occurredOn > today(),
    );
    if (future.length > 0) {
      const byPurchase = new Map<string, TransactionDto[]>();
      for (const t of future) {
        const key = t.installment?.groupId ?? t.id;
        byPurchase.set(key, [...(byPurchase.get(key) ?? []), t]);
      }
      const purchases = [...byPurchase.values()].map((xs) => {
        const dates = xs.map((t) => t.occurredOn).sort();
        const [first] = xs;
        return {
          installmentGroupId: first?.installment?.groupId ?? null,
          transactionId: first?.id ?? '',
          description: first?.description ?? '',
          paidByUserId: first?.paidByUserId ?? null,
          count: xs.length,
          totalCents: sum(xs),
          nextDate: dates[0] ?? '',
          lastDate: dates[dates.length - 1] ?? '',
        };
      });
      return problem(
        409,
        'household_has_future_expenses',
        'Ainda há despesas do casal com data futura (ex.: parcelas). Para sair, espere as datas passarem ou exclua esses lançamentos.',
        {
          meta: {
            reason: 'future_expenses',
            purchaseCount: purchases.length,
            expenseCount: future.length,
            totalCents: sum(future),
            lastDate: future
              .map((t) => t.occurredOn)
              .sort()
              .at(-1),
            purchases: purchases.slice(0, 10),
          },
        },
      );
    }
    const b = balanceOf(id);
    const self = fake.user?.id;
    if (b.status === 'owed' && (b.debtorUserId === self || b.creditorUserId === self)) {
      const youOwe = b.debtorUserId === self;
      return problem(
        409,
        'conflict',
        'Registre o acerto antes de sair: o saldo do casal precisa estar zerado.',
        {
          meta: {
            reason: 'balance_pending',
            amountCents: b.amountCents,
            direction: youOwe ? 'you_owe' : 'owed_to_you',
            counterpartUserId: youOwe ? b.creditorUserId : b.debtorUserId,
          },
        },
      );
    }
    if (fake.user) fake.user = { ...fake.user, households: [] };
    return json({ householdId: id, archived: false });
  }),

  // Tokens
  http.get('*/api/tokens', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    return json({ items: fake.tokens });
  }),
  http.post('*/api/tokens', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const parsed = createTokenBodySchema.safeParse(await request.json());
    if (!parsed.success) return zodProblem(parsed.error);
    const t: PersonalTokenDto = {
      id: nextId(),
      name: parsed.data.name,
      prefix: 'fin_pat_zz99yy88',
      scopes: parsed.data.scopes,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      expiresAt: parsed.data.expiresInDays
        ? new Date(Date.now() + parsed.data.expiresInDays * 86_400_000).toISOString()
        : null,
      revokedAt: null,
    };
    fake.tokens.push(t);
    return json({ ...t, token: 'fin_pat_zz99yy88_segredo-de-teste-0123456789' }, 201);
  }),
  http.delete('*/api/tokens/:id', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const t = fake.tokens.find((x) => x.id === params.id);
    if (t) t.revokedAt = new Date().toISOString();
    return new HttpResponse(null, { status: 204 });
  }),

  // OAuth do conector do Claude
  http.get('*/api/oauth/requests/:id', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const r = fake.oauthRequests.get(String(params.id));
    return r
      ? json(r)
      : problem(
          404,
          'oauth_request_not_found',
          'Pedido de autorização não encontrado ou expirado.',
        );
  }),
  http.post('*/api/oauth/requests/:id/decision', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const id = String(params.id);
    if (!fake.oauthRequests.has(id)) {
      return problem(
        404,
        'oauth_request_not_found',
        'Pedido de autorização não encontrado ou expirado.',
      );
    }
    const parsed = oauthDecisionBodySchema.safeParse(await request.json());
    if (!parsed.success) return zodProblem(parsed.error);
    fake.oauthRequests.delete(id);
    fake.decisions.push({ id, body: parsed.data });
    return json({
      redirectUrl: parsed.data.accept
        ? 'https://claude.ai/api/mcp/auth_callback?code=x&state=y'
        : 'https://claude.ai/api/mcp/auth_callback?error=access_denied&state=y',
    });
  }),
  http.get('*/api/oauth/connections', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    return json({ items: fake.connections });
  }),
  http.delete('*/api/oauth/connections/:id', async ({ request, params }) => {
    const denied = await guard(request);
    if (denied) return denied;
    if (!fake.connections.some((c) => c.id === params.id))
      return problem(404, 'not_found', 'Conexão não encontrada');
    fake.connections = fake.connections.filter((c) => c.id !== params.id);
    return new HttpResponse(null, { status: 204 });
  }),

  // Conta
  http.delete('*/api/me', async ({ request }) => {
    const denied = await guard(request);
    if (denied) return denied;
    const body = (await request.json()) as { confirmEmail: string };
    if (body.confirmEmail.trim().toLowerCase() !== fake.user?.email) {
      return problem(400, 'validation_error', 'O e-mail digitado não confere', {
        errors: [{ path: 'body.confirmEmail', message: 'O e-mail digitado não confere' }],
      });
    }
    if (fake.user.households.length > 0) {
      return problem(409, 'conflict', 'Saia dos seus casais antes de excluir a conta.');
    }
    fake.user = null;
    return new HttpResponse(null, { status: 204 });
  }),
];
