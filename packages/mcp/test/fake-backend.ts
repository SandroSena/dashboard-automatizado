import { randomUUID } from 'node:crypto';
import type {
  BalanceStatusDto,
  StartingBalanceDto,
  CategoryDto,
  CreateRecurringBody,
  CreateTransactionBody,
  HouseholdSummaryDto,
  RecurringDto,
  TransactionDto,
} from '@repo/shared';
import { McpUserError, type FinanceBackend } from '../src/index.js';

/** Backend falso (em memória) para os unitários das tools — não testa regras da API. */

export const SANDRO = '00000000-0000-7000-8000-00000000000a';
export const LAURA = '00000000-0000-7000-8000-00000000000b';
export const ANA = '00000000-0000-7000-8000-00000000000c';
export const HOUSEHOLD = '00000000-0000-7000-8000-0000000000aa';

const CATS: [string, string, 'expense' | 'income', string[]][] = [
  ['housing', 'Moradia', 'expense', ['aluguel', 'condomínio', 'iptu']],
  ['groceries', 'Mercado', 'expense', ['supermercado', 'feira', 'hortifruti']],
  ['restaurants', 'Restaurantes e delivery', 'expense', ['restaurante', 'ifood', 'delivery']],
  ['transport', 'Transporte', 'expense', ['uber', 'combustível', 'gasolina', 'ônibus', 'metrô']],
  ['health', 'Saúde', 'expense', ['farmácia', 'médico', 'consulta', 'plano de saúde']],
  ['leisure', 'Lazer', 'expense', ['cinema', 'show', 'passeio']],
  ['subscriptions', 'Assinaturas', 'expense', ['streaming', 'netflix', 'spotify', 'academia']],
  ['other', 'Outros', 'expense', ['diversos']],
  ['utilities', 'Contas da casa', 'expense', ['luz', 'energia', 'água', 'gás', 'internet']],
  ['education', 'Educação', 'expense', ['curso', 'escola', 'faculdade', 'livros']],
  ['shopping', 'Compras', 'expense', ['roupas', 'eletrônicos']],
  ['pets', 'Pets', 'expense', ['pet shop', 'veterinário', 'ração']],
  ['travel', 'Viagem', 'expense', ['hotel', 'passagem', 'hospedagem']],
  ['gifts', 'Presentes', 'expense', ['presente', 'aniversário']],
  ['salary', 'Salário', 'income', ['pagamento', 'holerite']],
  ['freelance', 'Freelance', 'income', ['freela', 'projeto']],
  ['investment_income', 'Rendimentos', 'income', ['juros', 'dividendos', 'rendimento']],
  ['refund', 'Reembolso', 'income', ['estorno', 'devolução']],
  ['other_income', 'Outras receitas', 'income', []],
];

function categoriesFor(
  context: 'personal' | 'household',
  householdId: string | null,
): CategoryDto[] {
  return CATS.filter(([, , kind]) => context === 'personal' || kind === 'expense').map(
    ([systemKey, name, kind, aliases], i) => ({
      id: `${context === 'personal' ? '10000000' : '20000000'}-0000-7000-8000-${String(i).padStart(12, '0')}`,
      name,
      kind,
      systemKey,
      colorIndex: (i % 8) + 1,
      customColor: null,
      context,
      householdId,
      aliases,
      archived: false,
      archivedAt: null,
    }),
  );
}

export interface FakeOptions {
  /** Usuário autenticado (padrão Sandro). */
  userId?: string;
  /** Com casal (Sandro + Laura; Ana ex-membro). Padrão true. */
  withHousehold?: boolean;
  /** Categorias pessoais extras criadas pelo usuário (sem system_key). */
  extraCategories?: readonly { name: string; kind?: 'expense' | 'income'; aliases?: string[] }[];
}

/** "Hoje" do fake = 24/11/2026: mês corrente até o dia 24; futuro/passado = mês inteiro. */
function fakeWindow(month: string) {
  const monthStatus = month < '2026-11' ? 'past' : month === '2026-11' ? 'current' : 'future';
  return {
    period: { from: `${month}-01`, to: `${month}-${monthStatus === 'current' ? '24' : '28'}` },
    isPartialMonth: monthStatus === 'current',
    monthStatus,
  } as const;
}

function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

/**
 * Status financeiro de exemplo (hoje 24/11/2026): veio de outubro +R$ 1.850,00, salário em
 * 05/11, recorrente de aluguel ainda não lançado no dia 28 → mais baixo −R$ 412,30 em 28/11.
 */
export function sampleBalanceStatus(): BalanceStatusDto {
  return {
    today: '2026-11-24',
    month: '2026-11',
    empty: false,
    startingPoint: null,
    countedFrom: '2026-10-01',
    current: {
      month: '2026-11',
      carryInCents: 185_000,
      carryInSource: 'previous_month',
      todayBalanceCents: 199_700,
      closingCents: -41_230,
      incomeCents: 1_200_000,
      expenseCents: 1_426_230,
      monthResultCents: -226_230,
      launchedExpenseCents: 1_186_230,
      launchedIncomeCents: 1_200_000,
      hasIncome: true,
      income: { totalCents: 1_200_000, count: 1, items: [] },
      expenses: { totalCents: 1_186_230, count: 13, items: [] },
      happened: {
        period: { from: '2026-11-01', to: '2026-11-24' },
        incomeCents: 1_200_000,
        incomeCount: 1,
        expenseCents: 1_185_300,
        expenseCount: 12,
        recurringExpenseCount: 1,
      },
      upcoming: {
        period: { from: '2026-11-25', to: '2026-11-30' },
        incomeCents: 0,
        expenseCents: 240_930,
        futureIncome: { totalCents: 0, count: 0, items: [] },
        futureExpenses: { totalCents: 930, count: 1, items: [] },
        recurringIncome: { totalCents: 0, count: 0, items: [] },
        recurring: {
          totalCents: 240_000,
          count: 1,
          items: [
            {
              recurringId: '00000000-0000-7000-8000-0000000000f1',
              description: 'Aluguel',
              category: {
                id: '00000000-0000-7000-8000-0000000000c1',
                name: 'Moradia',
                kind: 'expense',
                systemKey: 'housing',
                colorIndex: 1,
                customColor: null,
              },
              bank: 'nubank',
              chargeOn: '2026-11-28',
              amountCents: 240_000,
            },
          ],
        },
      },
      lowest: { date: '2026-11-28', balanceCents: -41_230 },
      recoversOn: null,
    },
    // Próximo mês com os números do usuário: receitas 12.999,84; gastos lançados 3.398,30;
    // recorrentes 3.574,50 (aqui só o total; a lista vem resumida) → resultado +6.027,04.
    next: {
      month: '2026-12',
      period: { from: '2026-12-01', to: '2026-12-31' },
      carryInCents: -41_230,
      incomeCents: 1_299_984,
      launchedIncomeCents: 1_299_984,
      expenseCents: 339_830 + 357_450,
      launchedExpenseCents: 339_830,
      monthResultCents: 602_704,
      closingCents: 561_474,
      hasIncome: true,
      income: { totalCents: 1_299_984, count: 2, items: [] },
      expenses: { totalCents: 339_830, count: 5, items: [] },
      recurringIncome: { totalCents: 0, count: 0, items: [] },
      recurring: {
        totalCents: 357_450,
        count: 8,
        items: [
          {
            recurringId: '00000000-0000-7000-8000-0000000000f1',
            description: 'Aluguel',
            category: {
              id: '00000000-0000-7000-8000-0000000000c1',
              name: 'Moradia',
              kind: 'expense',
              systemKey: 'housing',
              colorIndex: 1,
              customColor: null,
            },
            bank: 'nubank',
            chargeOn: '2026-12-05',
            amountCents: 240_000,
          },
        ],
      },
    },
    months: [
      {
        month: '2026-10',
        carryInCents: 0,
        carryInSource: 'none',
        incomeCents: 1_200_000,
        expenseCents: 1_015_000,
        closingCents: 185_000,
        monthResultCents: 185_000,
        status: 'past',
        hasIncome: true,
      },
      {
        month: '2026-11',
        carryInCents: 185_000,
        carryInSource: 'previous_month',
        incomeCents: 1_200_000,
        expenseCents: 1_426_230,
        closingCents: -41_230,
        monthResultCents: -226_230,
        status: 'current',
        hasIncome: true,
      },
      {
        month: '2026-12',
        carryInCents: -41_230,
        carryInSource: 'previous_month',
        incomeCents: 1_299_984,
        expenseCents: 697_280,
        closingCents: 561_474,
        monthResultCents: 602_704,
        status: 'next',
        hasIncome: true,
      },
    ],
    daily: [],
  };
}

export class FakeBackend implements FinanceBackend {
  /** Resposta de `getBalanceStatus` (os testes podem trocar). */
  balanceStatus: BalanceStatusDto = sampleBalanceStatus();
  /** Ponto de partida de quem fala (o fake não valida regras da API). */
  startingBalance: StartingBalanceDto | null = null;
  readonly userId: string;
  readonly transactions: TransactionDto[] = [];
  readonly calls: { method: string; args: unknown[] }[] = [];
  private readonly households: HouseholdSummaryDto[];
  /** Categorias pessoais (mutáveis: create/rename/delete_category) e do casal. */
  readonly personalCategories: CategoryDto[];
  readonly householdCategories: CategoryDto[];

  constructor(options: FakeOptions = {}) {
    this.userId = options.userId ?? SANDRO;
    const member = (userId: string, displayName: string, joinOrder: number, former = false) => ({
      userId,
      displayName,
      role: joinOrder === 1 ? ('owner' as const) : ('member' as const),
      joinedAt: '2026-01-01T12:00:00.000Z',
      joinOrder,
      isCurrentUser: userId === this.userId,
      former,
      leftAt: former ? '2026-02-01T12:00:00.000Z' : null,
      avatarUrl: null,
    });
    this.personalCategories = categoriesFor('personal', null);
    this.householdCategories = categoriesFor('household', HOUSEHOLD);
    for (const extra of options.extraCategories ?? []) {
      this.personalCategories.push(
        this.newCategory(extra.name, extra.kind ?? 'expense', extra.aliases ?? []),
      );
    }
    this.households =
      options.withHousehold === false
        ? []
        : [
            {
              id: HOUSEHOLD,
              name: 'Sandro & Laura',
              role: 'owner',
              members: [
                member(SANDRO, 'Sandro', 1),
                member(ANA, 'Ana', 2, true),
                member(LAURA, 'Laura Sena', 3),
              ],
            },
          ];
  }

  private log(method: string, ...args: unknown[]) {
    this.calls.push({ method, args });
  }

  private newCategory(name: string, kind: 'expense' | 'income', aliases: readonly string[]) {
    return {
      id: randomUUID(),
      name,
      kind,
      systemKey: null,
      colorIndex: null,
      customColor: null,
      context: 'personal' as const,
      householdId: null,
      aliases: [...aliases],
      archived: false,
      archivedAt: null,
    } satisfies CategoryDto;
  }

  private categoriesOf(context: 'personal' | 'household', householdId: string | null) {
    if (context === 'personal') return this.personalCategories;
    return householdId === HOUSEHOLD ? this.householdCategories : [];
  }

  createCategory(input: Parameters<FinanceBackend['createCategory']>[0]) {
    this.log('createCategory', input);
    const existing = this.personalCategories.find(
      (c) =>
        !c.archived &&
        c.kind === input.kind &&
        c.name.toLowerCase() === input.name.trim().toLowerCase(),
    );
    if (existing) return Promise.resolve({ created: false as const, existing });
    const category = this.newCategory(input.name.trim(), input.kind, input.aliases ?? []);
    this.personalCategories.push(category);
    return Promise.resolve({ created: true as const, category });
  }

  updateCategory(id: string, body: Parameters<FinanceBackend['updateCategory']>[1]) {
    this.log('updateCategory', id, body);
    if (this.householdCategories.some((c) => c.id === id)) {
      return Promise.reject(new McpUserError('Esta é uma categoria do casal.'));
    }
    const c = this.personalCategories.find((x) => x.id === id);
    if (!c) return Promise.reject(new McpUserError('Categoria não encontrada.'));
    if (body.name !== undefined) c.name = body.name;
    if (body.aliases !== undefined) c.aliases = [...body.aliases];
    return Promise.resolve(c);
  }

  deleteCategory(id: string) {
    this.log('deleteCategory', id);
    const i = this.personalCategories.findIndex((x) => x.id === id);
    const c = this.personalCategories[i];
    if (!c) return Promise.reject(new McpUserError('Categoria não encontrada.'));
    if (c.systemKey) return Promise.reject(new McpUserError('Categoria padrão.'));
    if (this.transactions.some((t) => t.category.id === id)) {
      return Promise.reject(new McpUserError('Categoria com lançamentos.'));
    }
    this.personalCategories.splice(i, 1);
    return Promise.resolve({ name: c.name });
  }

  me() {
    this.log('me');
    const self = this.userId === SANDRO ? 'Sandro' : 'Laura Sena';
    return Promise.resolve({ userId: this.userId, displayName: self, households: this.households });
  }

  listCategories(input: {
    context: 'personal' | 'household';
    householdId?: string;
    kind?: 'expense' | 'income';
  }) {
    this.log('listCategories', input);
    const all = this.categoriesOf(input.context, input.householdId ?? null);
    return Promise.resolve(input.kind ? all.filter((c) => c.kind === input.kind) : all);
  }

  createTransaction(body: CreateTransactionBody) {
    this.log('createTransaction', body);
    const category = this.categoriesOf(body.context, body.householdId ?? null).find(
      (c) => c.id === body.categoryId,
    );
    if (!category) throw new McpUserError('Categoria não encontrada');
    const n = body.installments ?? 1;
    const base = Math.floor(body.amountCents / n);
    const rest = body.amountCents - base * n;
    const groupId = n > 1 ? randomUUID() : null;
    const items: TransactionDto[] = [];
    for (let i = 0; i < n; i++) {
      items.push({
        id: randomUUID(),
        context: body.context,
        householdId: body.householdId ?? null,
        type: body.type,
        amountCents: base + (i === 0 ? rest : 0),
        occurredOn: addMonths(body.occurredOn, i),
        description: body.description,
        paymentMethod: body.paymentMethod ?? null,
        bank: body.bank ?? null,
        category: {
          id: category.id,
          name: category.name,
          kind: category.kind,
          systemKey: category.systemKey,
          colorIndex: category.colorIndex,
          customColor: category.customColor,
        },
        paidByUserId: body.paidByUserId ?? null,
        createdByUserId: this.userId,
        installment: groupId ? { groupId, number: i + 1, total: n } : null,
        recurringId: null,
      });
    }
    this.transactions.push(...items);
    return Promise.resolve(items);
  }

  getTransaction(id: string) {
    this.log('getTransaction', id);
    const t = this.transactions.find((x) => x.id === id);
    if (!t) return Promise.reject(new McpUserError('Lançamento não encontrado'));
    return Promise.resolve(t);
  }

  updateTransaction(id: string, body: Record<string, unknown>) {
    this.log('updateTransaction', id, body);
    const t = this.transactions.find((x) => x.id === id);
    if (!t) return Promise.reject(new McpUserError('Lançamento não encontrado'));
    const scope = body.scope ?? 'this';
    const inst = t.installment;
    const targets =
      scope === 'this' || !inst
        ? [t]
        : this.transactions.filter(
            (x) =>
              x.installment?.groupId === inst.groupId &&
              (scope === 'all' || x.installment.number >= inst.number),
          );
    for (const target of targets) this.applyUpdate(target, body);
    return Promise.resolve({ ...t, updatedCount: targets.length });
  }

  private applyUpdate(t: TransactionDto, body: Record<string, unknown>) {
    if (typeof body.amountCents === 'number') t.amountCents = body.amountCents;
    if (typeof body.description === 'string') t.description = body.description;
    if (typeof body.occurredOn === 'string') t.occurredOn = body.occurredOn;
    if (typeof body.paidByUserId === 'string') t.paidByUserId = body.paidByUserId;
    if (typeof body.bank === 'string') t.bank = body.bank as TransactionDto['bank'];
    if (typeof body.categoryId === 'string') {
      const c = this.categoriesOf(t.context, t.householdId).find((x) => x.id === body.categoryId);
      if (c)
        t.category = {
          id: c.id,
          name: c.name,
          kind: c.kind,
          systemKey: c.systemKey,
          colorIndex: c.colorIndex,
          customColor: c.customColor,
        };
    }
  }

  deleteTransaction(id: string, scope: 'this' | 'following') {
    this.log('deleteTransaction', id, scope);
    const i = this.transactions.findIndex((x) => x.id === id);
    if (i < 0) return Promise.reject(new McpUserError('Lançamento não encontrado'));
    const [removed] = this.transactions.splice(i, 1);
    return Promise.resolve(removed ? [removed.id] : []);
  }

  listTransactions(query: Parameters<FinanceBackend['listTransactions']>[0]) {
    this.log('listTransactions', query);
    const items = this.transactions.filter(
      (t) =>
        (query.context === 'all' || t.context === query.context) &&
        (!query.from || t.occurredOn >= query.from) &&
        (!query.to || t.occurredOn <= query.to) &&
        (!query.categoryId || t.category.id === query.categoryId) &&
        (!query.bank || (t.context === 'personal' && (t.bank ?? 'none') === query.bank)) &&
        (!query.q || t.description.toLowerCase().includes(query.q.toLowerCase())) &&
        (query.installments !== 'only' || t.installment !== null),
    );
    return Promise.resolve({ items: items.slice(0, query.limit), nextCursor: null });
  }

  /** Mesmas regras da API: hoje (2026-11-24) já passou; total = parcelas que existem. */
  getInstallmentPurchase(groupId: string) {
    this.log('getInstallmentPurchase', groupId);
    const parcels = this.transactions
      .filter((t) => t.installment?.groupId === groupId)
      .sort((a, b) => (a.installment?.number ?? 0) - (b.installment?.number ?? 0));
    const ref = parcels[0];
    if (!ref?.installment) return Promise.reject(new McpUserError('Parcelamento não encontrado'));
    const today = '2026-11-24';
    const items = parcels.map((t) => ({
      id: t.id,
      number: t.installment?.number ?? 0,
      occurredOn: t.occurredOn,
      amountCents: t.amountCents,
      status:
        t.occurredOn < today
          ? ('past' as const)
          : t.occurredOn === today
            ? ('today' as const)
            : ('upcoming' as const),
      paidByUserId: t.paidByUserId,
    }));
    const total = items.reduce((s, i) => s + i.amountCents, 0);
    const paid = items
      .filter((i) => i.status !== 'upcoming')
      .reduce((s, i) => s + i.amountCents, 0);
    const present = new Set(items.map((i) => i.number));
    return Promise.resolve({
      groupId,
      context: ref.context,
      householdId: ref.householdId,
      type: ref.type,
      description: ref.description,
      category: ref.category,
      paymentMethod: ref.paymentMethod,
      bank: ref.bank,
      paidByUserId: ref.paidByUserId,
      installmentTotal: ref.installment.total,
      missingNumbers: Array.from({ length: ref.installment.total }, (_, i) => i + 1).filter(
        (n) => !present.has(n),
      ),
      totalCents: total,
      paidCents: paid,
      remainingCents: total - paid,
      items,
    });
  }

  searchTransactions(input: { q: string; limit: number }) {
    this.log('searchTransactions', input);
    const hits = this.transactions.filter((t) =>
      t.description.toLowerCase().includes(input.q.toLowerCase()),
    );
    const personal = hits.filter((t) => t.context === 'personal');
    const household = hits.filter((t) => t.context === 'household');
    // Agrupado por compra (simplificado: sem totais; o representante é a 1ª parcela achada).
    const grouped = (list: TransactionDto[]) => {
      const seen = new Map<string, { transaction: TransactionDto; matched: number }>();
      for (const t of list) {
        const key = t.installment?.groupId ?? t.id;
        const g = seen.get(key);
        if (g) g.matched += 1;
        else seen.set(key, { transaction: t, matched: 1 });
      }
      return [...seen.values()].map(({ transaction: t, matched }) => ({
        transaction: t,
        purchase: t.installment
          ? {
              groupId: t.installment.groupId,
              description: t.description,
              installmentTotal: t.installment.total,
              parcelCount: t.installment.total,
              matchedCount: matched,
              totalCents: 0,
              paidCents: 0,
              remainingCents: 0,
              firstDate: t.occurredOn,
              lastDate: t.occurredOn,
              next: null,
            }
          : null,
      }));
    };
    const group = (list: TransactionDto[]) => {
      const results = grouped(list);
      return {
        total: list.length,
        items: list.slice(0, input.limit),
        results: results.slice(0, input.limit),
        resultTotal: results.length,
      };
    };
    const p = group(personal);
    const hh = this.households.map((h) => ({
      householdId: h.id,
      householdName: h.name,
      ...group(household),
    }));
    return Promise.resolve({
      query: input.q,
      total: hits.length,
      resultTotal: p.resultTotal + hh.reduce((s, g) => s + g.resultTotal, 0),
      personal: p,
      households: hh,
    });
  }

  getMonthlySummary(input: Parameters<FinanceBackend['getMonthlySummary']>[0]) {
    this.log('getMonthlySummary', input);
    const month = input.month ?? '2026-11';
    const inMonth = this.transactions.filter(
      (t) => t.context === input.context && t.occurredOn.startsWith(month),
    );
    const income = inMonth
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + t.amountCents, 0);
    const expense = inMonth
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.amountCents, 0);
    const incomeCount = inMonth.filter((t) => t.type === 'income').length;
    const totals = {
      incomeCents: income,
      expenseCents: expense,
      balanceCents: income - expense,
      savingsRate: income > 0 ? (income - expense) / income : null,
      count: inMonth.length,
      incomeCount,
      expenseCount: inMonth.length - incomeCount,
    };
    const window = fakeWindow(month);
    return Promise.resolve({
      context: input.context,
      householdId: input.householdId ?? null,
      month,
      ...window,
      ...totals,
      previous: {
        month: '2026-10',
        period: { from: '2026-10-01', to: '2026-10-24' },
        incomeCents: 0,
        expenseCents: 0,
        balanceCents: 0,
        savingsRate: null,
        count: 0,
        incomeCount: 0,
        expenseCount: 0,
        hasTransactions: false,
      },
      pace: {
        spentShare: income > 0 ? expense / income : null,
        monthShare:
          window.monthStatus === 'current' ? 24 / 30 : window.monthStatus === 'past' ? 1 : 0,
        elapsedDays: window.monthStatus === 'current' ? 24 : window.monthStatus === 'past' ? 30 : 0,
        daysInMonth: 30,
        status: 'none' as const,
      },
      change: {
        incomeCents: income,
        expenseCents: expense,
        balanceCents: income - expense,
        incomeRatio: null,
        expenseRatio: null,
      },
    });
  }

  getDailyBreakdown(input: Parameters<FinanceBackend['getDailyBreakdown']>[0]) {
    this.log('getDailyBreakdown', input);
    const month = input.month ?? '2026-11';
    const window = fakeWindow(month);
    const expense = this.transactions
      .filter(
        (t) =>
          t.context === input.context && t.type === 'expense' && t.occurredOn.startsWith(month),
      )
      .reduce((s, t) => s + t.amountCents, 0);
    const current = window.monthStatus === 'current';
    // Média do mês anterior inteiro (só o caso usado nos testes: nov → out, 31 dias).
    const previousExpense = this.transactions
      .filter(
        (t) =>
          t.context === input.context && t.type === 'expense' && t.occurredOn.startsWith('2026-10'),
      )
      .reduce((s, t) => s + t.amountCents, 0);
    // Outubro como 1º mês de uso (nada antes de 01/10 no contexto) → não compara.
    const usedBefore = this.transactions.some(
      (t) => t.context === input.context && t.occurredOn < '2026-10-01',
    );
    const previousAverage =
      current && usedBefore && previousExpense > 0
        ? {
            month: '2026-10',
            averageDailyExpenseCents: Math.round(previousExpense / 31),
            changeRatio:
              Math.round(((expense * 31 - previousExpense * 24) / (previousExpense * 24)) * 1000) /
              1000,
          }
        : null;
    return Promise.resolve({
      context: input.context,
      householdId: input.householdId ?? null,
      month,
      ...window,
      today: '2026-11-24',
      daysInMonth: 30,
      elapsedDays: current ? 24 : window.monthStatus === 'past' ? 30 : 0,
      incomeCents: 0,
      expenseCents: expense,
      days: [],
      weeks: [],
      topDay: null,
      zeroExpenseDays: 0,
      averageDailyExpenseCents: current ? Math.round(expense / 24) : null,
      previousAverage,
      projectionAvailableFrom: current ? '2026-11-05' : null,
      projection: current
        ? {
            expenseCents: Math.round((expense * 30) / 24),
            method: 'daily-average' as const,
            basedOnDays: 24,
            exceedsIncome: null,
          }
        : null,
    });
  }

  getSpendingByCategory(input: Parameters<FinanceBackend['getSpendingByCategory']>[0]) {
    this.log('getSpendingByCategory', input);
    const month = input.month ?? '2026-11';
    return Promise.resolve({
      context: input.context,
      householdId: input.householdId ?? null,
      month,
      ...fakeWindow(month),
      totalCents: 0,
      items: [],
    });
  }

  setBudget(input: Parameters<FinanceBackend['setBudget']>[0]) {
    this.log('setBudget', input);
    const c = this.categoriesOf(input.context, input.householdId ?? null).find(
      (x) => x.id === input.categoryId,
    );
    if (!c) return Promise.reject(new McpUserError('Categoria não encontrada'));
    return Promise.resolve({
      id: randomUUID(),
      context: input.context,
      householdId: input.householdId ?? null,
      month: input.month,
      category: {
        id: c.id,
        name: c.name,
        kind: c.kind,
        systemKey: c.systemKey,
        colorIndex: c.colorIndex,
        customColor: c.customColor,
      },
      amountCents: input.amountCents,
    });
  }

  getHouseholdBalance(householdId: string) {
    this.log('getHouseholdBalance', householdId);
    return Promise.resolve({
      householdId,
      status: 'owed' as const,
      debtorUserId: LAURA,
      creditorUserId: SANDRO,
      amountCents: 4550,
      viewerRole: this.userId === SANDRO ? ('creditor' as const) : ('debtor' as const),
      since: null,
      members: [
        {
          userId: SANDRO,
          displayName: 'Sandro',
          joinOrder: 1,
          isCurrentUser: this.userId === SANDRO,
          former: false,
          paidCents: 9100,
          shareCents: 4550,
          settlementsPaidCents: 0,
          settlementsReceivedCents: 0,
          netCents: 4550,
        },
        {
          userId: LAURA,
          displayName: 'Laura Sena',
          joinOrder: 3,
          isCurrentUser: this.userId === LAURA,
          former: false,
          paidCents: 0,
          shareCents: 4550,
          settlementsPaidCents: 0,
          settlementsReceivedCents: 0,
          netCents: -4550,
        },
      ],
    });
  }

  registerSettlement(
    householdId: string,
    body: Parameters<FinanceBackend['registerSettlement']>[1],
  ) {
    this.log('registerSettlement', householdId, body);
    return Promise.resolve({
      id: randomUUID(),
      householdId,
      fromUserId: body.fromUserId,
      toUserId: body.toUserId,
      amountCents: body.amountCents,
      settledOn: body.settledOn,
      note: body.note ?? null,
      createdByUserId: this.userId,
    });
  }

  // ─── recorrentes (regras simplificadas: hoje = 2026-11-24, mês curto → último dia) ─────

  readonly recurring: RecurringDto[] = [];

  private chargeIn(month: string, day: number): string {
    const [y, m] = month.split('-').map(Number) as [number, number];
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return `${month}-${String(Math.min(day, last)).padStart(2, '0')}`;
  }

  private upcoming(from: string, day: number, count: number): string[] {
    const dates: string[] = [];
    let month = from.slice(0, 7);
    let first = this.chargeIn(month, day);
    if (first < from) {
      month = addMonths(`${month}-01`, 1).slice(0, 7);
      first = this.chargeIn(month, day);
    }
    dates.push(first);
    while (dates.length < count) {
      month = addMonths(`${month}-01`, 1).slice(0, 7);
      dates.push(this.chargeIn(month, day));
    }
    return dates;
  }

  listRecurring(query: Parameters<FinanceBackend['listRecurring']>[0]) {
    this.log('listRecurring', query);
    const items = this.recurring.filter(
      (r) =>
        (query.context === 'all' || r.context === query.context) &&
        (query.status === 'all' || r.status === query.status),
    );
    // Mesma regra da API: ativos já iniciados; metade por recorrente (ímpar com quem criou).
    const active = items.filter((r) => r.status === 'active' && r.startsOn <= '2026-11-24');
    const counted = active.filter((r) => r.type === 'expense');
    const share = (r: RecurringDto) =>
      r.createdByUserId === this.userId
        ? r.amountCents - Math.floor(r.amountCents / 2)
        : Math.floor(r.amountCents / 2);
    return Promise.resolve({
      items,
      summary: {
        monthlyTotalCents: counted.reduce((s, r) => s + r.amountCents, 0),
        monthlyIncomeCents: active
          .filter((r) => r.type === 'income' && r.context === 'personal')
          .reduce((s, r) => s + r.amountCents, 0),
        yourShareCents:
          query.context === 'household' ? counted.reduce((s, r) => s + share(r), 0) : null,
      },
    });
  }

  getRecurring(id: string) {
    this.log('getRecurring', id);
    const r = this.recurring.find((x) => x.id === id);
    if (!r) return Promise.reject(new McpUserError('Recorrente não encontrado'));
    return Promise.resolve(r);
  }

  async createRecurring(body: CreateRecurringBody) {
    this.log('createRecurring', body);
    const category = this.categoriesOf(body.context, body.householdId ?? null).find(
      (c) => c.id === body.categoryId,
    );
    if (!category) throw new McpUserError('Categoria não encontrada');
    const type = body.type ?? 'expense';
    if (type === 'income' && body.context === 'household') {
      throw new McpUserError('No casal, recorrente é só despesa');
    }
    if (category.kind !== type) throw new McpUserError('Categoria de outro tipo');
    const today = '2026-11-24';
    const from = body.startsOn && body.startsOn > today ? body.startsOn : today;
    const dates = this.upcoming(from, body.dayOfMonth, 4);
    const chargesToday = dates[0] === today;
    const r: RecurringDto = {
      id: randomUUID(),
      context: body.context,
      householdId: body.householdId ?? null,
      type,
      description: body.description,
      amountCents: body.amountCents,
      category: {
        id: category.id,
        name: category.name,
        kind: category.kind,
        systemKey: category.systemKey,
        colorIndex: category.colorIndex,
        customColor: category.customColor,
      },
      paymentMethod: body.paymentMethod ?? null,
      bank: body.bank ?? null,
      dayOfMonth: body.dayOfMonth,
      startsOn: body.startsOn ?? today,
      nextOccurrenceOn: (chargesToday ? dates[1] : dates[0]) ?? null,
      nextOccurrences: chargesToday ? dates.slice(1, 4) : dates.slice(0, 3),
      lastOccurrenceOn: chargesToday ? today : null,
      generatedCount: chargesToday ? 1 : 0,
      status: 'active',
      canceledAt: null,
      createdByUserId: this.userId,
      paidByUserId: body.context === 'household' ? this.userId : null,
      createdAt: '2026-11-24T15:00:00.000Z',
    };
    this.recurring.push(r);
    const generated = chargesToday
      ? await this.createTransaction({
          context: body.context,
          ...(body.householdId ? { householdId: body.householdId } : {}),
          type,
          amountCents: body.amountCents,
          categoryId: body.categoryId,
          occurredOn: today,
          description: body.description,
          ...(body.paymentMethod ? { paymentMethod: body.paymentMethod } : {}),
          ...(body.bank ? { bank: body.bank } : {}),
          ...(body.context === 'household' ? { paidByUserId: this.userId } : {}),
        })
      : [];
    for (const t of generated) t.recurringId = r.id;
    return { recurring: r, generated };
  }

  updateRecurring(id: string, body: Parameters<FinanceBackend['updateRecurring']>[1]) {
    this.log('updateRecurring', id, body);
    const r = this.recurring.find((x) => x.id === id);
    if (!r) return Promise.reject(new McpUserError('Recorrente não encontrado'));
    if (body.amountCents !== undefined) r.amountCents = body.amountCents;
    if (body.description !== undefined) r.description = body.description;
    if (body.bank !== undefined) r.bank = body.bank;
    if (body.dayOfMonth !== undefined) {
      r.dayOfMonth = body.dayOfMonth;
      r.nextOccurrences = this.upcoming('2026-11-25', body.dayOfMonth, 3);
      r.nextOccurrenceOn = r.nextOccurrences[0] ?? null;
    }
    return Promise.resolve({ recurring: r, generated: [] });
  }

  cancelRecurring(id: string) {
    this.log('cancelRecurring', id);
    const r = this.recurring.find((x) => x.id === id);
    if (!r) return Promise.reject(new McpUserError('Recorrente não encontrado'));
    r.status = 'canceled';
    r.canceledAt ??= '2026-11-24T15:00:00.000Z';
    r.nextOccurrenceOn = null;
    r.nextOccurrences = [];
    return Promise.resolve(r);
  }

  getBalanceStatus() {
    this.log('getBalanceStatus');
    return Promise.resolve(this.balanceStatus);
  }

  getStartingBalance() {
    this.log('getStartingBalance');
    return Promise.resolve(this.startingBalance);
  }

  setStartingBalance(body: { date: string; amountCents: number }) {
    this.log('setStartingBalance', body);
    this.startingBalance = { ...body, updatedAt: '2026-11-24T15:00:00.000Z' };
    return Promise.resolve(this.startingBalance);
  }

  clearStartingBalance() {
    this.log('clearStartingBalance');
    this.startingBalance = null;
    return Promise.resolve();
  }
}
