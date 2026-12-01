import type {
  BalanceStatusDto,
  CategoryDto,
  StartingBalanceDto,
  CreateRecurringBody,
  CreateTransactionBody,
  HouseholdBalanceDto,
  HouseholdSummaryDto,
  InstallmentPurchaseDto,
  ListTransactionsQuery,
  RecurringDto,
  RecurringSummaryDto,
  TransactionDto,
  UpdateRecurringBody,
  UpdateTransactionBody,
} from '@repo/shared';
import type { McpServer } from '@modelcontextprotocol/server';
import {
  addDays,
  BANK_LABELS,
  formatCents,
  formatDay,
  formatMonth,
  formatPercent,
  PAYMENT_LABELS,
  weekdayOf,
} from './format.js';
import { McpUserError, type FinanceBackend, type McpContext } from './ports.js';
import {
  findCategory,
  isUuid,
  resolveCategory,
  resolveHousehold,
  resolveMember,
} from './resolve.js';
import {
  addRecurringInput,
  addTransactionInput,
  cancelRecurringInput,
  createCategoryInput,
  deleteCategoryInput,
  deleteTransactionInput,
  getInstallmentPurchaseInput,
  getSummaryInput,
  householdOnlyInput,
  listCategoriesInput,
  listRecurringInput,
  listTransactionsInput,
  registerSettlementInput,
  renameCategoryInput,
  searchTransactionsInput,
  setBudgetInput,
  setStartingBalanceInput,
  updateRecurringInput,
  updateTransactionInput,
  type AddRecurringInput,
  type AddTransactionInput,
  type CancelRecurringInput,
  type CreateCategoryInput,
  type DeleteCategoryInput,
  type GetInstallmentPurchaseInput,
  type GetSummaryInput,
  type ListRecurringInput,
  type ListTransactionsInput,
  type RegisterSettlementInput,
  type RenameCategoryInput,
  type SetBudgetInput,
  type SetStartingBalanceInput,
  type UpdateRecurringInput,
  type UpdateTransactionInput,
} from './schemas.js';

interface ToolResult {
  [key: string]: unknown;
  content: { type: 'text'; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

const ok = (text: string, data: Record<string, unknown>): ToolResult => ({
  content: [{ type: 'text', text }],
  structuredContent: data,
});

const fail = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true });

export const READ_ONLY_MESSAGE =
  'Esta conexão tem só permissão de leitura, então não posso lançar nem alterar nada. Para liberar, o usuário precisa desconectar o Finanças e conectar de novo marcando "Permitir lançar e alterar" (ou usar um token pessoal com escopo write).';

const GENERIC_ERROR =
  'Não consegui concluir agora por um erro no Finanças. Tente de novo em instantes; se persistir, avise o usuário.';

/** Envolve o handler: erros do usuário viram mensagem acionável; o resto, genérico + log. */
async function run(
  ctx: McpContext,
  tool: string,
  fn: () => Promise<ToolResult>,
): Promise<ToolResult> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof McpUserError) {
      const details = error.issues
        .filter((i) => i.message !== error.message)
        .map((i) => `- ${i.field}: ${i.message}`);
      return fail([error.message, ...details].join('\n'));
    }
    ctx.onError?.(tool, error);
    return fail(GENERIC_ERROR);
  }
}

function requireWrite(ctx: McpContext): ToolResult | null {
  return ctx.canWrite ? null : fail(READ_ONLY_MESSAGE);
}

type Me = Awaited<ReturnType<FinanceBackend['me']>>;

/** Nome do membro do ponto de vista de quem fala ("você" para si mesmo). */
function memberLabel(me: Me, householdId: string | null, userId: string | null): string {
  if (!userId) return '';
  if (userId === me.userId) return 'você';
  const member = me.households
    .find((h) => h.id === householdId)
    ?.members.find((m) => m.userId === userId);
  if (!member) return 'ex-membro';
  return member.former ? `${member.displayName} (ex-membro)` : member.displayName;
}

function contextLabel(me: Me, t: Pick<TransactionDto, 'context' | 'householdId'>): string {
  if (t.context === 'personal') return 'Pessoal';
  const name = me.households.find((h) => h.id === t.householdId)?.name;
  return name ? `Casal (${name})` : 'Casal';
}

function signed(t: Pick<TransactionDto, 'type' | 'amountCents'>): string {
  return `${t.type === 'income' ? '+' : '−'}${formatCents(t.amountCents)}`;
}

function transactionLine(me: Me, t: TransactionDto, today: string): string {
  const parts = [
    formatDay(t.occurredOn, today),
    signed(t),
    t.description,
    t.category.name,
    contextLabel(me, t),
  ];
  if (t.context === 'household' && t.paidByUserId) {
    parts.push(`pago por ${memberLabel(me, t.householdId, t.paidByUserId)}`);
  }
  if (t.installment) parts.push(`parcela ${t.installment.number}/${t.installment.total}`);
  if (t.recurringId) parts.push('recorrente');
  if (t.paymentMethod) parts.push(PAYMENT_LABELS[t.paymentMethod] ?? t.paymentMethod);
  if (t.context === 'personal') parts.push(bankLabel(t.bank));
  return `• ${parts.join(' · ')} · id: ${t.id}`;
}

function bankLabel(bank: TransactionDto['bank']): string {
  return bank ? BANK_LABELS[bank] : 'sem banco';
}

function createdText(me: Me, items: readonly TransactionDto[], today: string): string {
  const first = items[0];
  if (!first) return 'Nada foi lançado.';
  const kind = first.type === 'income' ? 'Lançado (receita)' : 'Lançado';
  const tail: string[] = [first.category.name];
  const ctxLabel = first.context === 'personal' ? 'Pessoal' : contextLabel(me, first);
  if (items.length === 1) {
    tail.push(formatDay(first.occurredOn, today), ctxLabel);
    if (first.context === 'household' && first.paidByUserId) {
      tail.push(`pago por ${memberLabel(me, first.householdId, first.paidByUserId)}`);
    }
    if (first.context === 'personal') tail.push(bankLabel(first.bank));
    return `${kind}: ${formatCents(first.amountCents)} · ${tail.join(' · ')}`;
  }
  const total = items.reduce((sum, t) => sum + t.amountCents, 0);
  const last = items[items.length - 1] ?? first;
  const rest = items[1] ?? first;
  const split =
    first.amountCents === rest.amountCents
      ? `${items.length} × ${formatCents(first.amountCents)}`
      : `1ª de ${formatCents(first.amountCents)} + ${items.length - 1} × ${formatCents(rest.amountCents)}`;
  tail.push(
    `1ª em ${formatDay(first.occurredOn, today)}, última em ${formatDay(last.occurredOn, today)}`,
    ctxLabel,
  );
  if (first.context === 'household' && first.paidByUserId) {
    tail.push(`pago por ${memberLabel(me, first.householdId, first.paidByUserId)}`);
  }
  if (first.context === 'personal') tail.push(bankLabel(first.bank));
  return `${kind} em ${items.length}x: ${split} (total ${formatCents(total)}) · ${tail.join(' · ')}`;
}

/** Frase do saldo do ponto de vista de quem vê (CLAUDE.md, "Domínio do casal"). */
export function balanceSentence(b: HouseholdBalanceDto): string {
  if (b.status === 'settled' || b.amountCents === 0) return 'Vocês estão quites.';
  const name = (id: string | null) => {
    const m = b.members.find((x) => x.userId === id);
    if (!m) return 'ex-membro';
    if (m.isCurrentUser) return 'você';
    return m.former ? `${m.displayName} (ex-membro)` : m.displayName;
  };
  const amount = formatCents(b.amountCents);
  if (b.viewerRole === 'debtor') return `Você deve ${amount} para ${name(b.creditorUserId)}.`;
  if (b.viewerRole === 'creditor') return `${name(b.debtorUserId)} deve ${amount} para você.`;
  return `${name(b.debtorUserId)} deve ${amount} para ${name(b.creditorUserId)}.`;
}

function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y ?? 1970, m ?? 1, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

function householdContext(
  me: Me,
  context: 'personal' | 'household',
  ref: string | undefined,
): HouseholdSummaryDto | null {
  if (context === 'personal') {
    if (ref) {
      throw new McpUserError(
        '"household" só vale com context "household". Para o casal, use context "household".',
      );
    }
    return null;
  }
  return resolveHousehold(me.households, ref);
}

// ─── handlers (exportados para testes unitários) ─────────────────────────────────────────

export async function addTransaction(ctx: McpContext, input: AddTransactionInput) {
  const me = await ctx.backend.me();
  const context = input.context;
  const household = householdContext(me, context, input.household);
  let paidByUserId: string | undefined;
  if (household) {
    if (input.type !== 'expense') {
      throw new McpUserError(
        'O casal só registra despesas. Receitas são sempre pessoais: lance com context "personal".',
      );
    }
    if (input.bank) {
      throw new McpUserError(
        'Lançamento do casal não tem banco (o banco vale só para lançamentos pessoais). Omita bank e lance de novo.',
      );
    }
    paidByUserId = resolveMember(household, input.paid_by ?? 'eu', me.userId).userId;
  } else if (input.paid_by) {
    throw new McpUserError(
      'Lançamento pessoal não tem "quem pagou". Se foi uma despesa do casal, use context "household"; senão, omita paid_by.',
    );
  } else if (!input.bank) {
    throw new McpUserError(
      'Falta o banco. Pergunte ao usuário em qual banco foi (Nubank, Itaú, Bradesco ou outro) e lance de novo com bank.',
    );
  }
  const category = await resolveCategory(ctx.backend, {
    ref: input.category,
    context,
    ...(household ? { householdId: household.id } : {}),
    kind: input.type,
  });
  const body: CreateTransactionBody = {
    context,
    ...(household ? { householdId: household.id } : {}),
    type: input.type,
    amountCents: input.amount_cents,
    categoryId: category.id,
    occurredOn: input.occurred_on ?? ctx.today,
    description: input.description,
    ...(input.payment_method ? { paymentMethod: input.payment_method } : {}),
    ...(input.bank ? { bank: input.bank } : {}),
    ...(paidByUserId ? { paidByUserId } : {}),
    ...(input.installments ? { installments: input.installments } : {}),
  };
  const items = await ctx.backend.createTransaction(body);
  return ok(createdText(me, items, ctx.today), {
    items,
    transaction_ids: items.map((t) => t.id),
  });
}

export async function listTransactions(ctx: McpContext, input: ListTransactionsInput) {
  const me = await ctx.backend.me();
  if (input.month && (input.from || input.to)) {
    throw new McpUserError('Use "month" ou "from"/"to", não os dois.');
  }
  const range = input.month ? monthRange(input.month) : { from: input.from, to: input.to };
  let householdId: string | undefined;
  if (input.context === 'household')
    householdId = resolveHousehold(me.households, input.household).id;
  else if (input.household) {
    throw new McpUserError('"household" só vale com context "household".');
  }
  let categoryId: string | undefined;
  if (input.category) {
    if (input.context === 'all') {
      throw new McpUserError(
        'Para filtrar por categoria, informe context "personal" ou "household" (as categorias são separadas).',
      );
    }
    categoryId = (
      await resolveCategory(ctx.backend, {
        ref: input.category,
        context: input.context,
        ...(householdId ? { householdId } : {}),
        ...(input.type ? { kind: input.type } : {}),
      })
    ).id;
  }
  const query: ListTransactionsQuery = {
    context: input.context,
    ...(householdId ? { householdId } : {}),
    ...(range.from ? { from: range.from } : {}),
    ...(range.to ? { to: range.to } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(input.type ? { type: input.type } : {}),
    ...(input.bank ? { bank: input.bank } : {}),
    ...(input.search ? { q: input.search } : {}),
    ...(input.installments_only ? { installments: 'only' as const } : {}),
    ...(input.cursor ? { cursor: input.cursor } : {}),
    limit: input.limit,
  };
  const page = await ctx.backend.listTransactions(query);
  const lines = page.items.map((t) => transactionLine(me, t, ctx.today));
  const text =
    lines.length === 0
      ? 'Nenhum lançamento encontrado com esses filtros.'
      : [
          `${lines.length} lançamento(s)${page.nextCursor ? ' (há mais: repita com cursor = next_cursor)' : ''}:`,
          ...lines,
        ].join('\n');
  return ok(text, { items: page.items, next_cursor: page.nextCursor });
}

export async function updateTransaction(ctx: McpContext, input: UpdateTransactionInput) {
  const me = await ctx.backend.me();
  const current = await ctx.backend.getTransaction(input.id);
  const context = current.context;
  const household =
    context === 'household'
      ? (me.households.find((h) => h.id === current.householdId) ?? null)
      : null;
  const body: UpdateTransactionBody = {};
  if (input.type) body.type = input.type;
  if (input.amount_cents !== undefined) body.amountCents = input.amount_cents;
  if (input.occurred_on) body.occurredOn = input.occurred_on;
  if (input.description) body.description = input.description;
  if (input.payment_method !== undefined) body.paymentMethod = input.payment_method;
  if (input.bank) {
    if (context === 'household') {
      throw new McpUserError('Lançamento do casal não tem banco (só os pessoais); omita bank.');
    }
    body.bank = input.bank;
  }
  if (input.category) {
    body.categoryId = (
      await resolveCategory(ctx.backend, {
        ref: input.category,
        context,
        ...(household ? { householdId: household.id } : {}),
        kind: input.type ?? current.type,
      })
    ).id;
  }
  if (input.paid_by) {
    if (!household) {
      throw new McpUserError('Lançamento pessoal não tem "quem pagou"; omita paid_by.');
    }
    body.paidByUserId = resolveMember(household, input.paid_by, me.userId).userId;
  }
  if (Object.keys(body).length === 0) {
    throw new McpUserError('Informe ao menos um campo para alterar.');
  }
  if (input.scope !== 'this' && current.installment) body.scope = input.scope;
  const { updatedCount, ...updated } = await ctx.backend.updateTransaction(input.id, body);
  const line = transactionLine(me, updated, ctx.today).slice(2);
  const text =
    updatedCount > 1
      ? `Alteradas ${updatedCount} parcelas da compra: ${line}`
      : `Alterado: ${line}`;
  return ok(text, { transaction: updated, updated_count: updatedCount });
}

export async function getSummary(ctx: McpContext, input: GetSummaryInput) {
  const me = await ctx.backend.me();
  const household = householdContext(me, input.context, input.household);
  const query = {
    context: input.context,
    ...(household ? { householdId: household.id } : {}),
    ...(input.month ? { month: input.month } : {}),
  };
  const [summary, byCategory] = await Promise.all([
    ctx.backend.getMonthlySummary(query),
    ctx.backend.getSpendingByCategory(query),
  ]);
  const label = household ? `Casal (${household.name})` : 'Pessoal';
  const future = summary.monthStatus === 'future';
  const period = `${formatMonth(summary.month)}${
    summary.isPartialMonth
      ? ` (até ${formatDay(summary.period.to)})`
      : future
        ? ' (mês futuro: só o que já está lançado, como parcelas)'
        : ''
  }`;
  // Mês futuro: sem poupança nem variação (não há "resultado" ainda).
  const head =
    household || future
      ? `${label} · ${period}: ${future ? 'previsto' : 'gasto'} ${formatCents(summary.expenseCents)}${
          !household && summary.incomeCents > 0
            ? ` · receitas previstas ${formatCents(summary.incomeCents)}`
            : ''
        }.`
      : `${label} · ${period}: recebido ${formatCents(summary.incomeCents)} · gasto ${formatCents(summary.expenseCents)} · saldo ${formatCents(summary.balanceCents)} · poupança ${formatPercent(summary.savingsRate)}.`;
  // Sem lançamento no mês anterior (1º mês de uso) não há com o que comparar.
  const ratio = future || !summary.previous.hasTransactions ? null : summary.change.expenseRatio;
  const compare =
    ratio === null
      ? null
      : `Gastos vs. ${formatMonth(summary.previous.month)}${summary.isPartialMonth ? ' (mesmo período)' : ''}: ${ratio >= 0 ? '+' : ''}${(ratio * 100).toFixed(0)}%.`;
  // Estimativa (só no mês corrente): rotulada, nunca somada aos totais.
  const daily =
    summary.isPartialMonth && summary.expenseCents > 0
      ? await ctx.backend.getDailyBreakdown(query)
      : null;
  const estimate =
    daily?.projection && daily.averageDailyExpenseCents !== null
      ? `Estimativa (não é total): se seguir a média de ${formatCents(daily.averageDailyExpenseCents)} por dia, o gasto chega a ${formatCents(daily.projection.expenseCents)} no fim do mês.`
      : null;
  // Média por dia vs. a do mês anterior inteiro (null no 1º mês / sem despesa nele). Mesmo
  // corte da estimativa (a partir do dia 5): antes disso a média engana.
  const averageChange =
    daily?.projection && daily.previousAverage && daily.averageDailyExpenseCents !== null
      ? `Média por dia: ${formatCents(daily.averageDailyExpenseCents)} · em ${formatMonth(daily.previousAverage.month)} (mês inteiro) foi ${formatCents(daily.previousAverage.averageDailyExpenseCents)}: ${daily.previousAverage.changeRatio >= 0 ? '+' : ''}${(daily.previousAverage.changeRatio * 100).toFixed(1).replace('.', ',')}%.`
      : null;
  const cats = byCategory.items
    .slice(0, 8)
    .map((i) => `${i.category.name} ${formatCents(i.totalCents)} (${formatPercent(i.share)})`);
  const text = [
    head,
    compare,
    estimate,
    averageChange,
    cats.length > 0 ? `Por categoria: ${cats.join(' · ')}.` : 'Sem gastos no período.',
  ]
    .filter(Boolean)
    .join('\n');
  return ok(text, {
    summary,
    spending_by_category: byCategory,
    ...(daily?.projection
      ? {
          estimate: {
            label: 'estimativa',
            expense_cents: daily.projection.expenseCents,
            average_daily_expense_cents: daily.averageDailyExpenseCents,
            based_on_days: daily.projection.basedOnDays,
          },
        }
      : {}),
    ...(daily?.projection && daily.previousAverage
      ? {
          average_change: {
            month: daily.previousAverage.month,
            previous_average_daily_expense_cents: daily.previousAverage.averageDailyExpenseCents,
            change_ratio: daily.previousAverage.changeRatio,
          },
        }
      : {}),
  });
}

export async function listCategories(
  ctx: McpContext,
  input: {
    context: 'personal' | 'household';
    household?: string | undefined;
    kind?: 'expense' | 'income' | undefined;
  },
) {
  const me = await ctx.backend.me();
  const household = householdContext(me, input.context, input.household);
  const items = (
    await ctx.backend.listCategories({
      context: input.context,
      ...(household ? { householdId: household.id } : {}),
      ...(input.kind ? { kind: input.kind } : {}),
    })
  ).filter((c) => !c.archived);
  const lines = items.map((c) => {
    const extra = [
      c.kind === 'income' ? 'receita' : 'despesa',
      c.systemKey ? `chave ${c.systemKey}` : null,
      c.aliases.length > 0 ? `apelidos: ${c.aliases.join(', ')}` : null,
    ].filter(Boolean);
    return `• ${c.name} (${extra.join(' · ')})`;
  });
  const label = household ? `do casal (${household.name})` : 'pessoais';
  return ok(
    lines.length > 0
      ? [`Categorias ${label}:`, ...lines].join('\n')
      : `Nenhuma categoria ${label}.`,
    { items },
  );
}

export async function setBudget(ctx: McpContext, input: SetBudgetInput) {
  const me = await ctx.backend.me();
  const household = householdContext(me, input.context, input.household);
  const category = await resolveCategory(ctx.backend, {
    ref: input.category,
    context: input.context,
    ...(household ? { householdId: household.id } : {}),
    kind: 'expense',
  });
  const month = input.month ?? ctx.today.slice(0, 7);
  const budget = await ctx.backend.setBudget({
    context: input.context,
    ...(household ? { householdId: household.id } : {}),
    categoryId: category.id,
    month,
    amountCents: input.amount_cents,
  });
  return ok(
    `Orçamento definido: ${formatCents(budget.amountCents)} · ${budget.category.name} · ${formatMonth(budget.month)} · ${household ? `Casal (${household.name})` : 'Pessoal'}`,
    { budget },
  );
}

export async function listHouseholds(ctx: McpContext) {
  const me = await ctx.backend.me();
  if (me.households.length === 0) {
    return ok('Você não participa de nenhum casal no Finanças. Tudo é lançado como pessoal.', {
      households: [],
    });
  }
  const lines = me.households.map((h) => {
    const current = h.members
      .filter((m) => !m.former)
      .map((m) => (m.userId === me.userId ? `${m.displayName} (você)` : m.displayName));
    const former = h.members.filter((m) => m.former).map((m) => m.displayName);
    return `• Casal "${h.name}" · membros: ${current.join(', ')}${former.length ? ` · ex-membros: ${former.join(', ')}` : ''} · id: ${h.id}`;
  });
  return ok(lines.join('\n'), {
    households: me.households.map((h) => ({
      id: h.id,
      name: h.name,
      members: h.members.map((m) => ({
        user_id: m.userId,
        display_name: m.displayName,
        is_current_user: m.userId === me.userId,
        former: m.former,
        join_order: m.joinOrder,
      })),
    })),
  });
}

/** "Veio de …" do mês corrente, do ponto de vista do texto. */
function carryInLabel(s: BalanceStatusDto): string {
  const c = s.current;
  if (!c) return '';
  if (c.carryInSource === 'previous_month') {
    const [y, m] = c.month.split('-').map(Number);
    const prev = `${String(m === 1 ? (y ?? 0) - 1 : y)}-${String(m === 1 ? 12 : (m ?? 1) - 1).padStart(2, '0')}`;
    return `Veio de ${formatMonth(prev).split('/')[0] ?? ''}: ${formatCents(c.carryInCents)}`;
  }
  if (c.carryInSource === 'starting_point' && s.startingPoint) {
    return `Ponto de partida (fim de ${formatDay(s.startingPoint.date, '0000')}): ${formatCents(c.carryInCents)}`;
  }
  return 'Começou do zero (sem ponto de partida)';
}

/** Resultado do mês com sinal explícito: "+R$ 6.027,04" / "−R$ 6.468,59" / "R$ 0,00". */
function signedCents(cents: number): string {
  return cents > 0 ? `+${formatCents(cents)}` : formatCents(cents);
}

/**
 * Texto do status financeiro (tudo já calculado pela API — aqui só a frase): hoje, fim do mês,
 * ponto mais baixo, o que já aconteceu / ainda vai acontecer, resultado do mês, aviso sem
 * receita, o próximo mês (veio, receitas, gastos lançados, recorrentes, resultado, fim) e os
 * últimos meses fechados.
 */
export function balanceStatusText(s: BalanceStatusDto): string {
  const c = s.current;
  if (s.empty || !c) {
    return 'Status financeiro (só pessoal): ainda não há lançamentos pessoais nem ponto de partida. Lance receitas e despesas (ou defina o ponto de partida em Preferências no app) para ver o saldo acumulado.';
  }
  const monthName = formatMonth(c.month).split('/')[0] ?? c.month;
  const lines = [
    `Status financeiro de ${formatMonth(c.month)} (só pessoal; não inclui o casal):`,
    `- ${carryInLabel(s)}`,
    `- Hoje (${formatDay(s.today, s.today)}): ${formatCents(c.todayBalanceCents)}`,
    `- Previsto para o fim do mês: ${formatCents(c.closingCents)}`,
  ];
  const recovers = c.recoversOn ? `; volta ao positivo em ${formatDay(c.recoversOn, s.today)}` : '';
  const stays =
    c.lowest.balanceCents < 0 && !c.recoversOn ? '; não volta ao positivo neste mês' : '';
  lines.push(
    `- Ponto mais baixo do mês: ${formatCents(c.lowest.balanceCents)} em ${formatDay(c.lowest.date, s.today)}${recovers}${stays}`,
  );
  const h = c.happened;
  const rec =
    h.recurringExpenseCount > 0
      ? `, ${String(h.recurringExpenseCount)} recorrente${h.recurringExpenseCount > 1 ? 's' : ''}`
      : '';
  lines.push(
    `- Já aconteceu: receitas ${formatCents(h.incomeCents)} (${String(h.incomeCount)}) · gastos ${formatCents(h.expenseCents)} (${String(h.expenseCount)}${rec})`,
  );
  const u = c.upcoming;
  if (
    u.futureIncome.count + u.futureExpenses.count + u.recurring.count + u.recurringIncome.count >
    0
  ) {
    const parts: string[] = [];
    if (u.futureIncome.count > 0)
      parts.push(
        `receitas lançadas ${formatCents(u.futureIncome.totalCents)} (${String(u.futureIncome.count)})`,
      );
    if (u.recurringIncome.count > 0)
      parts.push(
        `receitas recorrentes ainda não lançadas ${formatCents(u.recurringIncome.totalCents)} (${String(u.recurringIncome.count)})`,
      );
    if (u.futureExpenses.count > 0)
      parts.push(
        `gastos já lançados (parcelas e outros) ${formatCents(u.futureExpenses.totalCents)} (${String(u.futureExpenses.count)})`,
      );
    if (u.recurring.count > 0)
      parts.push(
        `recorrentes ainda não lançados ${formatCents(u.recurring.totalCents)} (${String(u.recurring.count)})`,
      );
    lines.push(`- Ainda vai acontecer: ${parts.join(' · ')}`);
  } else {
    lines.push('- Ainda vai acontecer: nada lançado nem recorrente para o resto do mês');
  }
  lines.push(
    `- Resultado de ${monthName} (receitas − gastos do mês inteiro, com os recorrentes; sem o que veio antes): ${signedCents(c.monthResultCents)}`,
  );
  if (!c.hasIncome)
    lines.push(
      `Atenção: nenhuma receita lançada em ${monthName} ainda — o fim do mês pode estar pior do que vai ser.`,
    );
  const n = s.next;
  if (n) {
    const nextName = formatMonth(n.month).split('/')[0] ?? n.month;
    lines.push(
      `Próximo mês — ${formatMonth(n.month)} (tudo previsto; só pessoal):`,
      `- Veio de ${monthName} (fim previsto): ${formatCents(n.carryInCents)}`,
      `- Receitas já lançadas: ${formatCents(n.income.totalCents)} (${String(n.income.count)})`,
      ...(n.recurringIncome.count > 0
        ? [
            `- Receitas recorrentes do mês: ${formatCents(n.recurringIncome.totalCents)} (${String(n.recurringIncome.count)})`,
          ]
        : []),
      `- Gastos já lançados (parcelas e outros): ${formatCents(n.expenses.totalCents)} (${String(n.expenses.count)})`,
      `- Recorrentes do mês: ${formatCents(n.recurring.totalCents)} (${String(n.recurring.count)})`,
      `- Resultado de ${nextName} (receitas − gastos − recorrentes): ${signedCents(n.monthResultCents)}`,
      `- Previsto para o fim de ${nextName}: ${formatCents(n.closingCents)}`,
    );
    if (!n.hasIncome)
      lines.push(
        `Atenção: nenhuma receita lançada em ${nextName} ainda — o fim de ${nextName} pode estar pior do que vai ser.`,
      );
  }
  const past = s.months
    .filter((m) => m.status === 'past')
    .slice(-3)
    .reverse();
  if (past.length > 0) {
    lines.push(
      `Meses anteriores: ${past.map((m) => `${formatMonth(m.month)} fechou em ${formatCents(m.closingCents)}`).join(' · ')}`,
    );
  }
  return lines.join('\n');
}

/** "fim de 31/10/2026: tinha R$ 2.000,00" / "…: estava devendo R$ 500,00". */
export function startingBalanceLabel(sb: Pick<StartingBalanceDto, 'date' | 'amountCents'>): string {
  const what =
    sb.amountCents < 0
      ? `estava devendo ${formatCents(-sb.amountCents)}`
      : `tinha ${formatCents(sb.amountCents)}`;
  return `fim de ${formatDay(sb.date, '0000')}: ${what}`;
}

export async function getStartingBalance(ctx: McpContext) {
  const sb = await ctx.backend.getStartingBalance();
  if (!sb) {
    return ok(
      'Você não tem ponto de partida: o saldo acumulado começa do zero no primeiro lançamento pessoal. Para definir, diga a data e quanto tinha (ou devia) no fim daquele dia.',
      { startingBalance: null },
    );
  }
  return ok(
    `Ponto de partida (${startingBalanceLabel(sb)}). Lançamentos pessoais com data até esse dia não contam no saldo acumulado; ele começa nesse valor.`,
    { startingBalance: sb },
  );
}

export async function setStartingBalance(ctx: McpContext, input: SetStartingBalanceInput) {
  if (input.date > ctx.today) {
    throw new McpUserError(
      `O ponto de partida não pode ser uma data futura (hoje é ${formatDay(ctx.today, '0000')}). Use hoje ou um dia que já passou.`,
    );
  }
  const before = await ctx.backend.getStartingBalance();
  const amountCents = input.situation === 'owed' ? -input.amount_cents : input.amount_cents;
  const sb = await ctx.backend.setStartingBalance({ date: input.date, amountCents });
  const replaced = before ? ` Substituiu o anterior (${startingBalanceLabel(before)}).` : '';
  return ok(
    `Ponto de partida definido (${startingBalanceLabel(sb)}). Só pessoal; lançamentos com data até esse dia deixam de contar no saldo acumulado.${replaced}`,
    { startingBalance: sb, previous: before },
  );
}

export async function clearStartingBalance(ctx: McpContext) {
  const before = await ctx.backend.getStartingBalance();
  if (!before) {
    return ok('Você não tinha ponto de partida; nada mudou.', { removed: false });
  }
  await ctx.backend.clearStartingBalance();
  return ok(
    `Ponto de partida removido (era ${startingBalanceLabel(before)}). Agora o saldo acumulado começa do zero no primeiro lançamento pessoal.`,
    { removed: true, previous: before },
  );
}

export async function getBalanceStatus(ctx: McpContext) {
  const status = await ctx.backend.getBalanceStatus();
  return ok(balanceStatusText(status), { status });
}

export async function getHouseholdBalance(
  ctx: McpContext,
  input: { household?: string | undefined },
) {
  const me = await ctx.backend.me();
  const household = resolveHousehold(me.households, input.household);
  const balance = await ctx.backend.getHouseholdBalance(household.id);
  return ok(`Casal (${household.name}): ${balanceSentence(balance)}`, { balance });
}

export async function registerSettlement(ctx: McpContext, input: RegisterSettlementInput) {
  const me = await ctx.backend.me();
  const household = resolveHousehold(me.households, input.household);
  const from = resolveMember(household, input.from, me.userId);
  const to = resolveMember(household, input.to, me.userId);
  if (from.userId === to.userId) {
    throw new McpUserError('Quem paga e quem recebe o acerto precisam ser pessoas diferentes.');
  }
  const settlement = await ctx.backend.registerSettlement(household.id, {
    fromUserId: from.userId,
    toUserId: to.userId,
    amountCents: input.amount_cents,
    settledOn: input.settled_on ?? ctx.today,
    ...(input.note ? { note: input.note } : {}),
  });
  const balance = await ctx.backend.getHouseholdBalance(household.id);
  const who = (m: { isCurrentUser: boolean; displayName: string }, capital: boolean) =>
    m.isCurrentUser ? (capital ? 'Você' : 'você') : m.displayName;
  return ok(
    `Acerto registrado: ${who(from, true)} pagou ${formatCents(settlement.amountCents)} para ${who(to, false)} · ${formatDay(settlement.settledOn, ctx.today)} · Casal (${household.name}). Acerto não conta como gasto. Saldo agora: ${balanceSentence(balance)}`,
    { settlement, balance },
  );
}

export async function searchTransactions(ctx: McpContext, input: { query: string; limit: number }) {
  const me = await ctx.backend.me();
  const r = await ctx.backend.searchTransactions({ q: input.query, limit: input.limit });
  if (r.total === 0) {
    return ok(`Nada encontrado para "${input.query}".`, { result: r });
  }
  const blocks: string[] = [`${r.total} resultado(s) para "${input.query}":`];
  if (r.personal.total > 0) {
    blocks.push(
      `Pessoal (${r.personal.total}):`,
      ...r.personal.items.map((t) => transactionLine(me, t, ctx.today)),
    );
  }
  for (const g of r.households) {
    if (g.total === 0) continue;
    blocks.push(
      `Casal ${g.householdName} (${g.total}):`,
      ...g.items.map((t) => transactionLine(me, t, ctx.today)),
    );
  }
  return ok(blocks.join('\n'), { result: r });
}

function purchaseText(me: Me, p: InstallmentPurchaseDto, today: string): string {
  const passed = p.items.filter((i) => i.status !== 'upcoming').length;
  const next = p.items.find((i) => i.status === 'upcoming');
  const last = p.items.at(-1);
  const head = [`${p.description} · ${p.installmentTotal}x`, p.category.name, contextLabel(me, p)];
  if (p.context === 'household' && p.paidByUserId) {
    head.push(`pago por ${memberLabel(me, p.householdId, p.paidByUserId)}`);
  }
  if (p.context === 'personal') head.push(bankLabel(p.bank));
  const lines = [
    head.join(' · '),
    `Total ${formatCents(p.totalCents)} · já ${passed === 1 ? 'passou' : 'passaram'} ${passed} de ${p.items.length} (${formatCents(p.paidCents)}) · falta ${formatCents(p.remainingCents)}.`,
    next
      ? `Próxima: ${formatDay(next.occurredOn, today)} · ${next.number}/${p.installmentTotal} · ${formatCents(next.amountCents)}${last ? ` · termina em ${formatDay(last.occurredOn, today)}` : ''}.`
      : 'Nenhuma parcela a vencer.',
  ];
  if (p.missingNumbers.length > 0) {
    lines.push(`Parcelas excluídas: ${p.missingNumbers.join(', ')}.`);
  }
  return lines.join('\n');
}

export async function getInstallmentPurchase(ctx: McpContext, input: GetInstallmentPurchaseInput) {
  const given = [input.id, input.group_id, input.search].filter((v) => v !== undefined);
  if (given.length !== 1) {
    throw new McpUserError('Informe só um: id (de uma parcela), group_id ou search.');
  }
  const me = await ctx.backend.me();
  let groupId = input.group_id;
  if (input.id) {
    const t = await ctx.backend.getTransaction(input.id);
    if (!t.installment) {
      throw new McpUserError(
        'Esse lançamento não é parcelado (não faz parte de uma compra em parcelas).',
      );
    }
    groupId = t.installment.groupId;
  } else if (input.search) {
    const r = await ctx.backend.searchTransactions({ q: input.search, limit: 20 });
    const found = new Map<string, string>();
    for (const g of [r.personal, ...r.households]) {
      for (const hit of g.results) {
        if (hit.purchase) found.set(hit.purchase.groupId, hit.purchase.description);
      }
    }
    if (found.size === 0) {
      throw new McpUserError(`Nenhuma compra parcelada encontrada para "${input.search}".`);
    }
    if (found.size > 1) {
      throw new McpUserError(
        `Há ${found.size} compras parceladas para "${input.search}": ${[...found]
          .map(([id, d]) => `${d} (group_id: ${id})`)
          .join('; ')}. Pergunte ao usuário qual e repita com group_id.`,
      );
    }
    groupId = [...found.keys()][0];
  }
  if (!groupId) throw new McpUserError('Compra parcelada não encontrada.');
  const purchase = await ctx.backend.getInstallmentPurchase(groupId);
  return ok(purchaseText(me, purchase, ctx.today), { purchase });
}

export async function deleteTransaction(
  ctx: McpContext,
  input: { id: string; scope: 'this' | 'following' },
) {
  const me = await ctx.backend.me();
  const current = await ctx.backend.getTransaction(input.id);
  const deleted = await ctx.backend.deleteTransaction(input.id, input.scope);
  const what = transactionLine(me, current, ctx.today).slice(2);
  return ok(
    deleted.length > 1
      ? `Excluídos ${deleted.length} lançamentos (esta parcela e as próximas): ${what}`
      : `Excluído: ${what}`,
    { deleted_ids: deleted },
  );
}

// ─── categorias pessoais (create/rename/delete) ──────────────────────────────────────────

const kindLabel = (kind: 'expense' | 'income'): string =>
  kind === 'income' ? 'receita' : 'despesa';

const aliasesLabel = (c: CategoryDto): string =>
  c.aliases.length > 0 ? `apelidos: ${c.aliases.join(', ')}` : 'sem apelidos';

const categoryLine = (c: CategoryDto): string =>
  `${c.name} · ${kindLabel(c.kind)} · Pessoal · ${aliasesLabel(c)}`;

export const HOUSEHOLD_CATEGORY_MESSAGE =
  'Pelo Claude só dá para criar, renomear ou excluir as suas categorias pessoais; as categorias do casal se gerenciam pela tela Categorias do app.';

/**
 * Categoria **pessoal** de quem fala, por id, nome exato ou apelido (sem "parte do nome": a
 * operação altera dados). Id desconhecido segue para a API, que decide (de outra pessoa →
 * não encontrada; do casal → recusa). Nome de categoria do casal → explica que é pelo app.
 */
async function resolveOwnCategory(
  ctx: McpContext,
  ref: string,
  kind: 'expense' | 'income' | undefined,
): Promise<{ id: string; category: CategoryDto | null }> {
  const kindFilter = kind ? { kind } : {};
  const personal = (
    await ctx.backend.listCategories({ context: 'personal', ...kindFilter })
  ).filter((c) => !c.archived);
  const match = findCategory(personal, ref, { allowPartial: false });
  if (match.status === 'found') return { id: match.category.id, category: match.category };
  if (match.status === 'ambiguous') {
    throw new McpUserError(
      `Mais de uma categoria pessoal corresponde a "${ref}": ${match.candidates
        .map((c) => `"${c.name}" (${kindLabel(c.kind)})`)
        .join(', ')}. Pergunte ao usuário qual (ou informe kind).`,
    );
  }
  if (isUuid(ref)) return { id: ref, category: null };
  const me = await ctx.backend.me();
  for (const h of me.households) {
    const shared = (
      await ctx.backend.listCategories({ context: 'household', householdId: h.id, ...kindFilter })
    ).filter((c) => !c.archived);
    if (findCategory(shared, ref, { allowPartial: false }).status !== 'none') {
      throw new McpUserError(
        `"${ref}" é uma categoria do casal (${h.name}). ${HOUSEHOLD_CATEGORY_MESSAGE}`,
      );
    }
  }
  const partial = findCategory(personal, ref);
  const suggestions =
    partial.status === 'found'
      ? [partial.category]
      : partial.status === 'ambiguous'
        ? partial.candidates
        : [];
  throw new McpUserError(
    suggestions.length > 0
      ? `Não achei a categoria pessoal "${ref}" com esse nome exato. Você quis dizer ${suggestions
          .map((c) => `"${c.name}"`)
          .join(' ou ')}? Confirme com o usuário e use o nome exato.`
      : `Categoria pessoal "${ref}" não encontrada. Categorias pessoais: ${personal
          .map((c) => `"${c.name}"`)
          .join(', ')}.`,
  );
}

export async function createCategory(ctx: McpContext, input: CreateCategoryInput) {
  const r = await ctx.backend.createCategory({
    kind: input.kind,
    name: input.name,
    ...(input.aliases ? { aliases: input.aliases } : {}),
  });
  if (!r.created) {
    const c = r.existing;
    const hint =
      input.aliases && input.aliases.length > 0
        ? ' Se a ideia era acrescentar apelidos, use rename_category com aliases (lista completa, incluindo os atuais).'
        : '';
    return ok(
      `Já existe a categoria pessoal de ${kindLabel(c.kind)} "${c.name}" (${aliasesLabel(c)}); nada foi criado.${hint}`,
      { created: false, category: c },
    );
  }
  const colorHint =
    r.category.colorIndex === null && r.category.customColor === null
      ? '. Ela está sem cor; dá para escolher uma cor pela tela Categorias do app.'
      : '';
  return ok(`Categoria criada: ${categoryLine(r.category)}${colorHint}`, {
    created: true,
    category: r.category,
  });
}

export async function renameCategory(ctx: McpContext, input: RenameCategoryInput) {
  if (input.new_name === undefined && input.aliases === undefined) {
    throw new McpUserError('Informe o novo nome (new_name) e/ou os apelidos (aliases).');
  }
  const target = await resolveOwnCategory(ctx, input.category, input.kind);
  const oldName = target.category?.name;
  const updated = await ctx.backend.updateCategory(target.id, {
    ...(input.new_name !== undefined ? { name: input.new_name } : {}),
    ...(input.aliases !== undefined ? { aliases: input.aliases } : {}),
  });
  const text =
    input.new_name === undefined
      ? `Apelidos atualizados: ${categoryLine(updated)}`
      : `Categoria renomeada: ${oldName ? `"${oldName}" → ` : ''}${categoryLine(updated)}. Os lançamentos e orçamentos dela continuam ligados a ela, já com o nome novo.`;
  return ok(text, { category: updated });
}

export async function deleteCategory(ctx: McpContext, input: DeleteCategoryInput) {
  const target = await resolveOwnCategory(ctx, input.category, input.kind);
  const { name } = await ctx.backend.deleteCategory(target.id);
  const kind = target.category ? `${kindLabel(target.category.kind)}, ` : '';
  return ok(
    `Categoria excluída: "${name}" (${kind}Pessoal). Ela não tinha lançamentos; orçamentos dela, se havia, foram apagados junto.`,
    { deleted_id: target.id, name },
  );
}

// ─── recorrentes (ADR 0027) ──────────────────────────────────────────────────────────────

/**
 * "R$ 55,90 · Netflix · Assinaturas · todo dia 15 · Pessoal · Nubank" (despesa) ou
 * "Receita · R$ 6.000,00 · Salário · Salário · todo dia 5 · Pessoal · Itaú".
 */
function recurringSummary(me: Me, r: RecurringDto): string {
  const parts = [
    ...(r.type === 'income' ? ['Receita'] : []),
    formatCents(r.amountCents),
    r.description,
    r.category.name,
    `todo dia ${String(r.dayOfMonth)}`,
    contextLabel(me, r),
  ];
  if (r.context === 'household' && r.paidByUserId) {
    parts.push(`pago por ${memberLabel(me, r.householdId, r.paidByUserId)}`);
  }
  if (r.paymentMethod) parts.push(PAYMENT_LABELS[r.paymentMethod] ?? r.paymentMethod);
  if (r.context === 'personal') parts.push(bankLabel(r.bank));
  return parts.join(' · ');
}

function recurringLine(me: Me, r: RecurringDto, today: string): string {
  const when =
    r.status === 'canceled'
      ? `cancelado${r.canceledAt ? ` em ${formatDay(r.canceledAt.slice(0, 10), today)}` : ''}`
      : `próximo ${formatDay(r.nextOccurrenceOn ?? '', today)}`;
  return `• ${recurringSummary(me, r)} · ${when} · ${String(r.generatedCount)} lançado(s) · id: ${r.id}`;
}

function nextText(r: RecurringDto, today: string): string {
  return r.nextOccurrences.length > 0
    ? `Próximos lançamentos: ${r.nextOccurrences.map((d) => formatDay(d, today)).join(', ')}.`
    : '';
}

function generatedText(generated: readonly TransactionDto[], today: string): string {
  const first = generated[0];
  if (!first) return '';
  return generated.length === 1
    ? `Já lancei o de ${formatDay(first.occurredOn, today)}.`
    : `Já lancei ${String(generated.length)} cobranças que venceram.`;
}

export async function addRecurring(ctx: McpContext, input: AddRecurringInput) {
  const me = await ctx.backend.me();
  const type = input.type;
  if (type === 'income' && input.context === 'household') {
    throw new McpUserError(
      'No casal, recorrente é só despesa: receita recorrente só no pessoal. Pergunte se é uma receita pessoal (aí crie com context "personal" e bank) — nada foi criado.',
    );
  }
  const household = householdContext(me, input.context, input.household);
  if (household && input.bank) {
    throw new McpUserError(
      'Recorrente do casal não tem banco (o banco vale só no pessoal). Omita bank e crie de novo.',
    );
  }
  if (!household && !input.bank) {
    throw new McpUserError(
      'Falta o banco. Pergunte ao usuário em qual banco é cobrado (Nubank, Itaú, Bradesco ou outro) e crie de novo com bank.',
    );
  }
  const category = await resolveCategory(ctx.backend, {
    ref: input.category,
    context: input.context,
    ...(household ? { householdId: household.id } : {}),
    kind: type,
  });
  const body: CreateRecurringBody = {
    context: input.context,
    ...(household ? { householdId: household.id } : {}),
    type,
    description: input.description,
    amountCents: input.amount_cents,
    categoryId: category.id,
    dayOfMonth: input.day_of_month,
    ...(input.starts_on ? { startsOn: input.starts_on } : {}),
    ...(input.payment_method ? { paymentMethod: input.payment_method } : {}),
    ...(input.bank ? { bank: input.bank } : {}),
  };
  const { recurring, generated } = await ctx.backend.createRecurring(body);
  const text = [
    `Recorrente criado: ${recurringSummary(me, recurring)}.`,
    generatedText(generated, ctx.today),
    nextText(recurring, ctx.today),
  ]
    .filter(Boolean)
    .join(' ');
  return ok(text, { recurring, generated });
}

export async function listRecurring(ctx: McpContext, input: ListRecurringInput) {
  const me = await ctx.backend.me();
  let householdId: string | undefined;
  if (input.context === 'household') {
    householdId = resolveHousehold(me.households, input.household).id;
  } else if (input.household) {
    throw new McpUserError('"household" só vale com context "household".');
  }
  const { items, summary } = await ctx.backend.listRecurring({
    context: input.context,
    ...(householdId ? { householdId } : {}),
    status: input.status,
  });
  const label =
    input.status === 'canceled' ? ' cancelado(s)' : input.status === 'all' ? '' : ' ativo(s)';
  const text =
    items.length === 0
      ? `Nenhum recorrente${label.replace('(s)', '')}.`
      : [
          `${String(items.length)} recorrente(s)${label}:`,
          ...items.map((r) => recurringLine(me, r, ctx.today)),
          recurringTotalText(summary, input.context),
        ]
          .filter(Boolean)
          .join('\n');
  return ok(text, { items, summary });
}

/**
 * Totais mensais (só ativos já iniciados — vêm prontos da API): despesas e, no casal, a metade
 * de quem fala (centavo ímpar com quem criou, calculado no servidor); receitas (só pessoais) em
 * linha separada. Nada a somar → sem linha.
 */
function recurringTotalText(summary: RecurringSummaryDto, context: string): string {
  const lines: string[] = [];
  if (summary.monthlyTotalCents > 0) {
    const total = `Total por mês: ${formatCents(summary.monthlyTotalCents)}`;
    if (summary.yourShareCents !== null) {
      lines.push(`${total} · sua metade: ${formatCents(summary.yourShareCents)}.`);
    } else {
      lines.push(context === 'all' ? `${total} (os do casal pelo valor cheio).` : `${total}.`);
    }
  }
  if (summary.monthlyIncomeCents > 0) {
    lines.push(
      `Receitas recorrentes por mês (só pessoais): ${formatCents(summary.monthlyIncomeCents)}.`,
    );
  }
  return lines.join('\n');
}

export async function updateRecurring(ctx: McpContext, input: UpdateRecurringInput) {
  const me = await ctx.backend.me();
  const current = await ctx.backend.getRecurring(input.id);
  if (current.status === 'canceled') {
    throw new McpUserError(
      'Esse recorrente está cancelado e não pode mais ser alterado. Para voltar a lançar, crie outro com add_recurring.',
    );
  }
  const body: UpdateRecurringBody = {};
  if (input.description) body.description = input.description;
  if (input.amount_cents !== undefined) body.amountCents = input.amount_cents;
  if (input.day_of_month !== undefined) body.dayOfMonth = input.day_of_month;
  if (input.starts_on) body.startsOn = input.starts_on;
  if (input.payment_method !== undefined) body.paymentMethod = input.payment_method;
  if (input.bank) {
    if (current.context === 'household') {
      throw new McpUserError('Recorrente do casal não tem banco (só os pessoais); omita bank.');
    }
    body.bank = input.bank;
  }
  if (input.category) {
    body.categoryId = (
      await resolveCategory(ctx.backend, {
        ref: input.category,
        context: current.context,
        ...(current.householdId ? { householdId: current.householdId } : {}),
        kind: current.type,
      })
    ).id;
  }
  if (Object.keys(body).length === 0) {
    throw new McpUserError('Informe ao menos um campo para alterar.');
  }
  const { recurring, generated } = await ctx.backend.updateRecurring(input.id, body);
  const from = recurring.nextOccurrenceOn
    ? ` Vale a partir de ${formatDay(recurring.nextOccurrenceOn, ctx.today)}; os já lançados não mudam.`
    : '';
  const text = [
    `Recorrente alterado: ${recurringSummary(me, recurring)}.${from}`,
    generatedText(generated, ctx.today),
  ]
    .filter(Boolean)
    .join(' ');
  return ok(text, { recurring, generated });
}

export async function cancelRecurring(ctx: McpContext, input: CancelRecurringInput) {
  const me = await ctx.backend.me();
  const recurring = await ctx.backend.cancelRecurring(input.id);
  return ok(
    `Recorrente cancelado: ${recurringSummary(me, recurring)}. Não lanço mais os próximos; os ${String(recurring.generatedCount)} já lançado(s) continuam.`,
    { recurring },
  );
}

// ─── registro ────────────────────────────────────────────────────────────────────────────

function todayNote(today: string): string {
  return `Hoje é ${today} (${weekdayOf(today)}) no fuso America/Sao_Paulo; ontem = ${addDays(today, -1)}, anteontem = ${addDays(today, -2)}.`;
}

export function registerTools(server: McpServer, ctx: McpContext): void {
  const today = todayNote(ctx.today);
  const readOnly = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;
  const write = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

  server.registerTool(
    'add_transaction',
    {
      title: 'Lançar gasto ou receita',
      description: [
        'Registra um gasto (expense) ou receita (income) no Finanças. Use quando o usuário disser que gastou, pagou, comprou ou recebeu algo ("gastei 45 no iFood ontem", "recebi 3.200 de salário").',
        'Valores em CENTAVOS inteiros: "45" → 4500; "R$ 1.200,50" → 120050 (ponto = milhar, vírgula = decimal); "1,5k" → 150000; "2 mil" → 200000; "mil e duzentos" → 120000; "50 conto" → 5000.',
        `Datas AAAA-MM-DD no fuso America/Sao_Paulo. ${today} "dia 5" que ainda não chegou neste mês = dia 5 do mês anterior.`,
        'Contexto: sem menção ao casal → "personal". "casal", "nosso", "da casa", "conta conjunta", "dividido" → "household" (só despesas, divididas 50/50; paid_by = quem pagou, padrão quem está falando; "a Laura pagou" → paid_by "Laura").',
        'Parcelado ("em 10x"): amount_cents = valor TOTAL e installments = 10; "no cartão" → payment_method "credit".',
        'Banco (bank) é OBRIGATÓRIO no PESSOAL: "no Nubank" → "nubank"; "no Itaú"/"no Itau" → "itau"; "no Bradesco" → "bradesco"; outro banco citado → "other". Se o usuário não disser o banco de um lançamento pessoal, PERGUNTE ("Em qual banco: Nubank, Itaú, Bradesco ou outro?") antes de lançar — nunca chute. No CASAL não há banco: omita bank (mesmo que o usuário cite um banco).',
        'Categoria: nome, apelido ou system_key (iFood/delivery → restaurants; Uber/99/ônibus → transport; mercado/supermercado → groceries; aluguel/condomínio → housing; luz/água/internet → utilities; salário → salary). Se não souber, chame list_categories.',
        'Se o contexto ("pagamos"), o valor, a categoria, a data ou (no pessoal) o banco forem ambíguos ou faltarem, PERGUNTE ao usuário antes de chamar. Depois, confirme ao usuário com o texto devolvido.',
      ].join('\n'),
      inputSchema: addTransactionInput,
      annotations: write,
    },
    async (args) =>
      requireWrite(ctx) ?? run(ctx, 'add_transaction', () => addTransaction(ctx, args)),
  );

  server.registerTool(
    'list_transactions',
    {
      title: 'Listar lançamentos',
      description: `Lista lançamentos visíveis ao usuário (pessoais dele e do casal), mais recentes primeiro, com ids para update_transaction/delete_transaction. Filtros: mês ou período, contexto, categoria (exige context personal ou household), tipo, banco (bank; só pessoais têm banco — com bank o casal não aparece; "none" = pessoais antigos sem banco), texto e installments_only (só parcelas). Linhas pessoais mostram o banco. ${today}`,
      inputSchema: listTransactionsInput,
      annotations: readOnly,
    },
    async (args) => run(ctx, 'list_transactions', () => listTransactions(ctx, args)),
  );

  server.registerTool(
    'search_transactions',
    {
      title: 'Procurar lançamentos',
      description:
        'Procura lançamentos existentes pelo texto da descrição (ex.: "uber", "aluguel"), agrupados em Pessoal e Casal. Só procura; nunca cria. Use para achar o id antes de alterar/excluir.',
      inputSchema: searchTransactionsInput,
      annotations: readOnly,
    },
    async (args) => run(ctx, 'search_transactions', () => searchTransactions(ctx, args)),
  );

  server.registerTool(
    'get_installment_purchase',
    {
      title: 'Ver compra parcelada',
      description: [
        'Mostra uma compra parcelada inteira: total, quantas parcelas já passaram (a de hoje conta como paga), quanto falta pagar, a próxima parcela e quando termina.',
        'Use para "quanto falta pagar da geladeira?", "quantas parcelas faltam da TV?". Informe só um: id de qualquer parcela (de list_transactions/search_transactions), group_id ou search (texto da descrição).',
        `Com search e mais de uma compra encontrada, pergunte ao usuário qual. Só mostra compras pessoais de quem fala ou do casal. ${today}`,
      ].join('\n'),
      inputSchema: getInstallmentPurchaseInput,
      annotations: readOnly,
    },
    async (args) => run(ctx, 'get_installment_purchase', () => getInstallmentPurchase(ctx, args)),
  );

  server.registerTool(
    'update_transaction',
    {
      title: 'Alterar lançamento',
      description: `Altera campos de um lançamento existente. Obtenha o id com list_transactions ou search_transactions; se houver mais de um candidato, pergunte qual. Valores em centavos; datas AAAA-MM-DD; bank troca o banco de um lançamento pessoal ("passa pro Nubank" → bank "nubank"; o casal não tem banco). Parcelado: scope "this" (padrão, só esta parcela), "following" (esta e as próximas) ou "all" (a compra inteira: "muda a categoria de todas as parcelas da TV" → all); em lote só mudam categoria, descrição, forma de pagamento, banco e quem pagou — valor, data e tipo só parcela a parcela. ${today}`,
      inputSchema: updateTransactionInput,
      annotations: { ...write, idempotentHint: true },
    },
    async (args) =>
      requireWrite(ctx) ?? run(ctx, 'update_transaction', () => updateTransaction(ctx, args)),
  );

  server.registerTool(
    'delete_transaction',
    {
      title: 'Excluir lançamento',
      description:
        'Exclui um lançamento pelo id. ANTES de chamar, confirme com o usuário citando valor, descrição e data. Parcelado: scope "this" (só esta parcela) ou "following" (esta e as próximas) — pergunte se não estiver claro.',
      inputSchema: deleteTransactionInput,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async (args) =>
      requireWrite(ctx) ?? run(ctx, 'delete_transaction', () => deleteTransaction(ctx, args)),
  );

  server.registerTool(
    'get_summary',
    {
      title: 'Resumo do mês',
      description: `Resumo de um mês: recebido, gasto, saldo, taxa de poupança, comparação com o mês anterior, gastos por categoria e, no mês em andamento, uma estimativa do gasto no fim do mês (média por dia × dias do mês; diga sempre que é estimativa). Pessoal (padrão) ou do casal (só despesas). Mês em andamento é contado até hoje. ${today}`,
      inputSchema: getSummaryInput,
      annotations: readOnly,
    },
    async (args) => run(ctx, 'get_summary', () => getSummary(ctx, args)),
  );

  server.registerTool(
    'get_balance_status',
    {
      title: 'Status financeiro (saldo acumulado pessoal)',
      description: `Saldo ACUMULADO pessoal de quem fala, transportado mês a mês (o que sobrou ou faltou no mês anterior entra no seguinte), até o fim do PRÓXIMO mês. Mês atual: saldo de hoje, previsto para o fim do mês (lançamentos já feitos + parcelas/receitas com data futura no mês + recorrentes ainda não lançados), resultado do mês (receitas − gastos, sem o saldo anterior), ponto mais baixo do mês e quando volta ao positivo. Próximo mês (tudo previsto): veio do mês atual, receitas e gastos já lançados com data nele, recorrentes do mês, resultado do mês e fim do mês. Mais os meses anteriores. Use para "qual meu saldo acumulado?", "como estou financeiramente?", "vou fechar o mês no azul?", "quanto vai sobrar no fim do mês?", "quanto vai sobrar em dezembro?" (se dezembro for o mês atual ou o próximo), "como fica o mês que vem?". Só PESSOAL: nunca inclui o casal (para o casal use get_household_balance). Só vai até o próximo mês: para meses depois dele não há previsão (diga isso; parcelas desses meses aparecem em list_transactions). Os números vêm prontos: repita-os, não recalcule. ${today}`,
      annotations: readOnly,
    },
    async () => run(ctx, 'get_balance_status', () => getBalanceStatus(ctx)),
  );

  const startingRules =
    'O ponto de partida é SÓ PESSOAL (de quem fala; não existe do casal), no máximo um, e vale para o FIM do dia informado: o saldo acumulado (get_balance_status) começa nesse valor e conta só lançamentos pessoais com data depois dele.';

  server.registerTool(
    'get_starting_balance',
    {
      title: 'Ver ponto de partida',
      description: `Mostra o ponto de partida do saldo acumulado de quem fala (data e quanto tinha ou devia no fim daquele dia), ou diz que não há. Use para "qual é meu ponto de partida?", "a partir de quando o saldo conta?". ${startingRules}`,
      annotations: readOnly,
    },
    async () => run(ctx, 'get_starting_balance', () => getStartingBalance(ctx)),
  );

  server.registerTool(
    'set_starting_balance',
    {
      title: 'Definir ponto de partida',
      description: [
        `Define (ou substitui) o ponto de partida do saldo acumulado. ${startingRules}`,
        'Exemplos: "meu ponto de partida é 01/11 com 2 mil na conta" → o valor vale para o fim do dia: date do dia 01/11, amount_cents 200000, situation "had_money"; "em 31/10 eu estava devendo 500" → date 31/10, amount_cents 50000, situation "owed".',
        'amount_cents é SEM sinal; o sinal vem de situation. Se não estiver claro se tinha ou devia, ou qual é a data, PERGUNTE antes. Data futura é recusada. Se já existir um ponto de partida, ele é substituído (a resposta diz qual era).',
        `Depois, confirme com o texto devolvido. ${today}`,
      ].join('\n'),
      inputSchema: setStartingBalanceInput,
      annotations: { ...write, idempotentHint: true },
    },
    async (args) =>
      requireWrite(ctx) ?? run(ctx, 'set_starting_balance', () => setStartingBalance(ctx, args)),
  );

  server.registerTool(
    'clear_starting_balance',
    {
      title: 'Remover ponto de partida',
      description: `Remove o ponto de partida de quem fala: o saldo acumulado volta a começar do zero no primeiro lançamento pessoal (nenhum lançamento é apagado). ANTES de chamar, confirme com o usuário citando a data e o valor atuais (veja get_starting_balance). Ex.: "apaga meu ponto de partida".`,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async () =>
      requireWrite(ctx) ?? run(ctx, 'clear_starting_balance', () => clearStartingBalance(ctx)),
  );

  server.registerTool(
    'list_categories',
    {
      title: 'Listar categorias',
      description:
        'Categorias do contexto (pessoal ou do casal) com system_key e apelidos. Use quando não souber em qual categoria lançar.',
      inputSchema: listCategoriesInput,
      annotations: readOnly,
    },
    async (args) => run(ctx, 'list_categories', () => listCategories(ctx, args)),
  );

  server.registerTool(
    'set_budget',
    {
      title: 'Definir orçamento',
      description: `Define (ou substitui) o orçamento mensal de uma categoria de despesa, em centavos. Ex.: "quero gastar no máximo 800 com mercado este mês" → category "Mercado", amount_cents 80000. ${today}`,
      inputSchema: setBudgetInput,
      annotations: { ...write, idempotentHint: true },
    },
    async (args) => requireWrite(ctx) ?? run(ctx, 'set_budget', () => setBudget(ctx, args)),
  );

  server.registerTool(
    'list_households',
    {
      title: 'Casais e membros',
      description:
        'Casais de que o usuário participa, com os nomes dos membros (para preencher paid_by/acertos). Ex-membros aparecem separados e não podem ser escolhidos.',
      annotations: readOnly,
    },
    async () => run(ctx, 'list_households', () => listHouseholds(ctx)),
  );

  server.registerTool(
    'get_household_balance',
    {
      title: 'Saldo do casal',
      description:
        'Saldo acumulado do casal: quem deve quanto para quem (despesas divididas 50/50 menos acertos). Ex.: "quanto a Laura me deve?".',
      inputSchema: householdOnlyInput,
      annotations: readOnly,
    },
    async (args) => run(ctx, 'get_household_balance', () => getHouseholdBalance(ctx, args)),
  );

  server.registerTool(
    'register_settlement',
    {
      title: 'Registrar acerto do casal',
      description: `Registra um acerto (transferência entre os membros para zerar o saldo; NÃO é gasto). Ex.: "paguei 120 pra Laura do acerto" → from "eu", to "Laura", amount_cents 12000. Confirme valor e direção com o usuário se houver dúvida. ${today}`,
      inputSchema: registerSettlementInput,
      annotations: write,
    },
    async (args) =>
      requireWrite(ctx) ?? run(ctx, 'register_settlement', () => registerSettlement(ctx, args)),
  );

  server.registerTool(
    'create_category',
    {
      title: 'Criar categoria pessoal',
      description: [
        'Cria uma categoria PESSOAL do usuário que está falando (só dele: a outra pessoa do casal não vê nem é afetada). Use quando o usuário pedir para criar/adicionar uma categoria: "crie uma categoria chamada Card Games" → name "Card Games"; "cria a categoria de receita Freelas" → name "Freelas", kind "income"; "cria categoria Pets, também chamada de cachorro e ração" → aliases ["cachorro", "ração"].',
        'Tipo: despesa por padrão; "de receita"/"de entrada" → kind "income". A categoria nasce sem cor (neutra) e não há como escolher cor por aqui: avise que dá para dar uma cor a ela pela tela Categorias do app.',
        'Se já existir uma categoria com o mesmo nome e tipo, nada é criado e a resposta avisa. Categorias do casal não são criadas pelo Claude: oriente o usuário a usar a tela Categorias do app.',
      ].join('\n'),
      inputSchema: createCategoryInput,
      annotations: write,
    },
    async (args) =>
      requireWrite(ctx) ?? run(ctx, 'create_category', () => createCategory(ctx, args)),
  );

  server.registerTool(
    'rename_category',
    {
      title: 'Renomear categoria pessoal',
      description: [
        'Renomeia uma categoria PESSOAL do usuário e/ou troca os apelidos dela: "renomeia Card Games para Jogos de cartas" → category "Card Games", new_name "Jogos de cartas". Identifique pelo nome exato, apelido ou id (veja list_categories).',
        'Categorias padrão também podem ser renomeadas. Os lançamentos e orçamentos continuam ligados à categoria.',
        'Só as categorias pessoais de quem fala: as do casal não podem ser alteradas pelo Claude (tela Categorias do app).',
      ].join('\n'),
      inputSchema: renameCategoryInput,
      annotations: { ...write, idempotentHint: true },
    },
    async (args) =>
      requireWrite(ctx) ?? run(ctx, 'rename_category', () => renameCategory(ctx, args)),
  );

  server.registerTool(
    'delete_category',
    {
      title: 'Excluir categoria pessoal',
      description: [
        'Exclui uma categoria PESSOAL criada pelo usuário: "apaga a categoria Jogos de cartas" → category "Jogos de cartas".',
        'ANTES de chamar, confirme com o usuário citando o nome da categoria. Para saber se há lançamentos nela, use list_transactions com context "personal" e category.',
        'Regra: só é excluída se NÃO tiver lançamentos; os orçamentos dela são apagados junto. Com lançamentos, ou se for uma categoria padrão do Finanças, ela não é excluída — o caminho é arquivá-la pela tela Categorias do app (some das listas e o histórico continua).',
        'Categorias do casal não podem ser excluídas pelo Claude.',
      ].join('\n'),
      inputSchema: deleteCategoryInput,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async (args) =>
      requireWrite(ctx) ?? run(ctx, 'delete_category', () => deleteCategory(ctx, args)),
  );

  const recurringRules =
    'Recorrente = lançamento de VALOR FIXO que se repete todo mês no mesmo dia. Despesa fixa (type "expense", pessoal ou do casal): aluguel, condomínio, Netflix, Spotify, academia, mensalidade, plano de celular. Receita fixa (type "income", SÓ PESSOAL — o casal só tem despesas): salário fixo (CLT), pró-labore fixo, aluguel recebido de valor fixo. PROIBIDO para VALOR VARIÁVEL, despesa ou receita (luz/energia, água, gás, fatura do cartão, consumo, salário variável/comissão, PJ ou freela que muda todo mês): esses se lançam mês a mês com add_transaction. Na dúvida, PERGUNTE se o valor é sempre o mesmo antes de criar. Receita no casal → explique que no casal recorrente é só despesa e pergunte se é pessoal.';

  server.registerTool(
    'add_recurring',
    {
      title: 'Criar recorrente (despesa ou receita fixa)',
      description: [
        'Cria um recorrente: o Finanças lança sozinho todo mês, no dia de cobrança (mês sem o dia → último dia), até ser cancelado. Use quando o usuário pedir para lançar todo mês. Despesa: "minha Netflix de 55,90 é todo dia 15, no Nubank" → type "expense", description "Netflix", amount_cents 5590, category "netflix", day_of_month 15, bank "nubank". Receita pessoal: "meu salário fixo de 6 mil cai todo dia 5 no Itaú" → type "income", description "Salário", amount_cents 600000, category "salary", day_of_month 5, bank "itau".',
        recurringRules,
        'Contexto: sem menção ao casal → "personal" (bank OBRIGATÓRIO: sem banco dito, pergunte). "do casal"/"nosso"/"da casa" → "household" (só despesa; sem bank; os lançamentos saem pagos por quem está falando).',
        `Sem retroativo: início no passado não lança meses passados; se a cobrança é hoje, o lançamento de hoje sai na hora. ${today}`,
        'Depois, confirme ao usuário com o texto devolvido (inclui as próximas datas).',
      ].join('\n'),
      inputSchema: addRecurringInput,
      annotations: write,
    },
    async (args) => requireWrite(ctx) ?? run(ctx, 'add_recurring', () => addRecurring(ctx, args)),
  );

  server.registerTool(
    'list_recurring',
    {
      title: 'Listar recorrentes',
      description: `Lista os recorrentes (pessoais de quem fala e do casal) com tipo (receitas marcadas "Receita"; o resto é despesa), valor, dia, próxima cobrança, quantos já foram lançados e o id (para update_recurring/cancel_recurring), mais o total por mês das despesas ativas já iniciadas, o total mensal das receitas recorrentes (só pessoais) e, com context "household", a metade de quem fala (já calculada: use o texto, não recalcule). Padrão: só os ativos. ${today}`,
      inputSchema: listRecurringInput,
      annotations: readOnly,
    },
    async (args) => run(ctx, 'list_recurring', () => listRecurring(ctx, args)),
  );

  server.registerTool(
    'update_recurring',
    {
      title: 'Alterar recorrente',
      description: [
        'Altera um recorrente pelo id (de list_recurring; se houver mais de um candidato, pergunte qual): valor, dia, descrição, categoria (do mesmo tipo), forma de pagamento, banco (só pessoal) ou início (só antes do 1º lançamento). "A Netflix subiu para 59,90" → amount_cents 5990. O TIPO não muda: despesa não vira receita nem o contrário — para isso, cancele (com confirmação) e crie outro com add_recurring.',
        'A mudança vale a partir do próximo lançamento ainda não feito (inclusive o deste mês, se ainda não saiu); os já lançados NÃO mudam (para corrigir um deles, use update_transaction). Cancelado não se altera.',
        recurringRules,
      ].join('\n'),
      inputSchema: updateRecurringInput,
      annotations: { ...write, idempotentHint: true },
    },
    async (args) =>
      requireWrite(ctx) ?? run(ctx, 'update_recurring', () => updateRecurring(ctx, args)),
  );

  server.registerTool(
    'cancel_recurring',
    {
      title: 'Cancelar recorrente',
      description:
        'Cancela um recorrente pelo id: para de lançar os próximos meses; os lançamentos já feitos continuam. ANTES de chamar, confirme com o usuário citando descrição, valor e dia. Não dá para reativar: para voltar, crie outro com add_recurring.',
      inputSchema: cancelRecurringInput,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async (args) =>
      requireWrite(ctx) ?? run(ctx, 'cancel_recurring', () => cancelRecurring(ctx, args)),
  );
}
