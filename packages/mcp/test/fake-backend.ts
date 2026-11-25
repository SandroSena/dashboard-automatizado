import { randomUUID } from 'node:crypto';
import type {
  CategoryDto,
  CreateTransactionBody,
  HouseholdSummaryDto,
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

function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

export class FakeBackend implements FinanceBackend {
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
    if (typeof body.amountCents === 'number') t.amountCents = body.amountCents;
    if (typeof body.description === 'string') t.description = body.description;
    if (typeof body.occurredOn === 'string') t.occurredOn = body.occurredOn;
    if (typeof body.paidByUserId === 'string') t.paidByUserId = body.paidByUserId;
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
    return Promise.resolve(t);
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
        (!query.q || t.description.toLowerCase().includes(query.q.toLowerCase())),
    );
    return Promise.resolve({ items: items.slice(0, query.limit), nextCursor: null });
  }

  searchTransactions(input: { q: string; limit: number }) {
    this.log('searchTransactions', input);
    const hits = this.transactions.filter((t) =>
      t.description.toLowerCase().includes(input.q.toLowerCase()),
    );
    const personal = hits.filter((t) => t.context === 'personal');
    const household = hits.filter((t) => t.context === 'household');
    return Promise.resolve({
      query: input.q,
      total: hits.length,
      personal: { total: personal.length, items: personal.slice(0, input.limit) },
      households: this.households.map((h) => ({
        householdId: h.id,
        householdName: h.name,
        total: household.length,
        items: household.slice(0, input.limit),
      })),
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
    const totals = {
      incomeCents: income,
      expenseCents: expense,
      balanceCents: income - expense,
      savingsRate: income > 0 ? (income - expense) / income : null,
    };
    return Promise.resolve({
      context: input.context,
      householdId: input.householdId ?? null,
      month,
      period: { from: `${month}-01`, to: `${month}-24` },
      isPartialMonth: true,
      ...totals,
      previous: {
        month: '2026-10',
        period: { from: '2026-10-01', to: '2026-10-24' },
        incomeCents: 0,
        expenseCents: 0,
        balanceCents: 0,
        savingsRate: null,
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

  getSpendingByCategory(input: Parameters<FinanceBackend['getSpendingByCategory']>[0]) {
    this.log('getSpendingByCategory', input);
    const month = input.month ?? '2026-11';
    return Promise.resolve({
      context: input.context,
      householdId: input.householdId ?? null,
      month,
      period: { from: `${month}-01`, to: `${month}-24` },
      isPartialMonth: true,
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
}
