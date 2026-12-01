import type { Category } from './category.js';
import { CivilDate, type YearMonth } from './civil-date.js';
import type { FinancialContext } from './context.js';
import { ForbiddenError, ValidationError } from './errors.js';
import type { Household } from './household.js';
import { Money } from './money.js';
import {
  Transaction,
  householdBank,
  validateBank,
  validateDescription,
  type Bank,
  type PaymentMethod,
  type TransactionType,
} from './transaction.js';

/**
 * Recorrente (ADR 0027): lançamento de **valor fixo** gerado todo mês no dia de cobrança
 * (dia inexistente no mês → último dia), até ser cancelado. Despesa (pessoal ou do casal) ou,
 * desde a revisão 2026-12-01, **receita só pessoal** (ex.: salário fixo). Contas e receitas de
 * valor variável (luz, água, gás, salário variável) ficam de fora por decisão do usuário. O tipo
 * é imutável depois de criado.
 *
 * O cursor `nextChargeOn` é a próxima cobrança **ainda não gerada**: gerar avança o cursor (com o
 * registro travado), então apagar um lançamento gerado nunca o faz voltar. Sem retroativo: a 1ª
 * cobrança é a primeira data de cobrança ≥ max(início, dia da criação).
 */
/** Receita recorrente pedida no casal (o casal só tem despesas — ADR 0011). */
export const RECURRING_HOUSEHOLD_INCOME_MESSAGE =
  'No casal, recorrente é só despesa: receita recorrente só no pessoal';
/** PATCH tentando trocar despesa ↔ receita. */
export const RECURRING_TYPE_IMMUTABLE_MESSAGE =
  'O tipo do recorrente (despesa ou receita) não muda depois de criado: cancele e crie outro';

/** Teto de cobranças geradas numa execução (catch-up de uma rotina parada por muito tempo). */
export const MAX_CHARGES_PER_RUN = 120;
/** Início no máximo 24 meses à frente (mesmo horizonte do seletor de meses). */
export const MAX_START_MONTHS_AHEAD = 24;

export interface RecurringExpenseProps {
  readonly id: string;
  readonly context: FinancialContext;
  /** Despesa ou receita (receita só no pessoal); imutável. */
  readonly type: TransactionType;
  readonly description: string;
  readonly amount: Money;
  readonly categoryId: string;
  readonly paymentMethod: PaymentMethod | null;
  /** Só pessoal (obrigatório); sempre `null` no casal. */
  readonly bank: Bank | null;
  /** 1–31; mês sem esse dia → último dia do mês. */
  readonly dayOfMonth: number;
  /** Data de início informada pelo usuário. */
  readonly startsOn: CivilDate;
  /** "Hoje" (São Paulo) na criação — limite do "sem retroativo". */
  readonly createdOn: CivilDate;
  /** Próxima cobrança ainda não gerada. */
  readonly nextChargeOn: CivilDate;
  /** Data da última cobrança gerada (`null` = nenhuma ainda). */
  readonly lastChargedOn: CivilDate | null;
  /** Quantos lançamentos já foram gerados (contagem histórica: não diminui se um for apagado). */
  readonly generatedCount: number;
  /** Quem criou; no casal é sempre quem "pagou" (`paid_by`) os lançamentos gerados. */
  readonly createdByUserId: string;
  readonly canceledAt: Date | null;
  readonly createdAt: Date;
}

export type NewRecurringContext =
  | { readonly kind: 'personal'; readonly ownerId: string }
  | { readonly kind: 'household'; readonly household: Household };

export interface NewRecurringInput {
  readonly id: string;
  /** Padrão `expense` (compatibilidade com quem não manda o tipo). */
  readonly type?: TransactionType | undefined;
  readonly description: string;
  readonly amountCents: number;
  readonly category: Category;
  readonly paymentMethod?: PaymentMethod | null | undefined;
  readonly bank?: Bank | null | undefined;
  readonly dayOfMonth: number;
  readonly startsOn: CivilDate;
  readonly createdByUserId: string;
  readonly today: CivilDate;
  readonly now: Date;
}

export interface RecurringChanges {
  /** Só para conferir: diferente do atual → `ValidationError` (o tipo é imutável). */
  readonly type?: TransactionType;
  readonly description?: string;
  readonly amountCents?: number;
  readonly paymentMethod?: PaymentMethod | null;
  readonly bank?: Bank;
  readonly dayOfMonth?: number;
  readonly startsOn?: CivilDate;
}

const maxDate = (a: CivilDate, b: CivilDate): CivilDate => (a.isAfter(b) ? a : b);

/** Data de cobrança no mês: o dia pedido ou o último dia do mês. */
export function chargeDateIn(month: YearMonth, dayOfMonth: number): CivilDate {
  return CivilDate.of(month.year, month.month, Math.min(dayOfMonth, month.daysInMonth));
}

/** Primeira data de cobrança ≥ `from`. */
export function firstChargeOnOrAfter(from: CivilDate, dayOfMonth: number): CivilDate {
  const inMonth = chargeDateIn(from.yearMonth, dayOfMonth);
  return inMonth.isBefore(from) ? chargeDateIn(from.yearMonth.next(), dayOfMonth) : inMonth;
}

/** `count` datas de cobrança a partir de `first` (inclusive), mês a mês. */
export function chargesFrom(first: CivilDate, dayOfMonth: number, count: number): CivilDate[] {
  const dates: CivilDate[] = [];
  let cursor = first;
  while (dates.length < count) {
    dates.push(cursor);
    cursor = chargeDateIn(cursor.yearMonth.next(), dayOfMonth);
  }
  return dates;
}

/**
 * Agenda de um recorrente **novo** (a mesma do `RecurringExpense.create`): valida dia e início
 * e devolve a 1ª cobrança = primeira data de cobrança ≥ max(início, hoje) — sem retroativo.
 */
export function firstChargeForNew(input: {
  readonly dayOfMonth: number;
  readonly startsOn: CivilDate;
  readonly today: CivilDate;
}): CivilDate {
  const dayOfMonth = validateDay(input.dayOfMonth);
  const startsOn = validateStart(input.startsOn, input.today);
  return firstChargeOnOrAfter(maxDate(startsOn, input.today), dayOfMonth);
}

function validateDay(day: number): number {
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    throw ValidationError.field('dayOfMonth', 'Dia de cobrança deve ser de 1 a 31');
  }
  return day;
}

function validateStart(startsOn: CivilDate, today: CivilDate): CivilDate {
  if (startsOn.isAfter(today.addMonths(MAX_START_MONTHS_AHEAD))) {
    throw ValidationError.field(
      'startsOn',
      `Início pode ser no máximo ${MAX_START_MONTHS_AHEAD} meses à frente`,
    );
  }
  return startsOn;
}

function validateCategory(
  category: Category,
  context: FinancialContext,
  type: TransactionType,
  current?: string,
): void {
  if (!category.belongsTo(context)) {
    throw ValidationError.field('categoryId', 'Categoria não pertence a este contexto');
  }
  if (category.kind !== type) {
    throw ValidationError.field(
      'categoryId',
      type === 'expense'
        ? 'Recorrente de despesa precisa de uma categoria de despesa'
        : 'Recorrente de receita precisa de uma categoria de receita',
    );
  }
  if (category.isArchived && category.id !== current) {
    throw ValidationError.field('categoryId', 'Categoria arquivada');
  }
}

export class RecurringExpense {
  private constructor(readonly props: RecurringExpenseProps) {}

  /**
   * Regras: pessoal só do próprio dono (com banco); casal só por membro ativo, sem banco, e os
   * lançamentos saem como pagos por quem criou, e só despesa. Categoria do mesmo tipo e
   * contexto, ativa.
   */
  static create(context: NewRecurringContext, input: NewRecurringInput): RecurringExpense {
    const type: TransactionType = input.type ?? 'expense';
    let financialContext: FinancialContext;
    let bank: Bank | null = null;
    if (context.kind === 'personal') {
      if (context.ownerId !== input.createdByUserId) {
        throw new ForbiddenError('Recorrente pessoal só pode ser criado pelo dono');
      }
      financialContext = { kind: 'personal', ownerId: context.ownerId };
      bank = validateBank(input.bank);
    } else {
      if (!context.household.isMember(input.createdByUserId)) {
        throw new ForbiddenError('Só membros do casal podem criar recorrentes no casal');
      }
      if (type !== 'expense') {
        throw ValidationError.field('type', RECURRING_HOUSEHOLD_INCOME_MESSAGE);
      }
      if (input.bank !== undefined && input.bank !== null) throw householdBank();
      financialContext = { kind: 'household', householdId: context.household.id };
    }
    validateCategory(input.category, financialContext, type);
    const nextChargeOn = firstChargeForNew(input);
    return new RecurringExpense({
      id: input.id,
      context: financialContext,
      type,
      description: validateDescription(input.description),
      amount: Money.positive(input.amountCents, 'amountCents'),
      categoryId: input.category.id,
      paymentMethod: input.paymentMethod ?? null,
      bank,
      dayOfMonth: input.dayOfMonth,
      startsOn: input.startsOn,
      createdOn: input.today,
      nextChargeOn,
      lastChargedOn: null,
      generatedCount: 0,
      createdByUserId: input.createdByUserId,
      canceledAt: null,
      createdAt: input.now,
    });
  }

  static restore(props: RecurringExpenseProps): RecurringExpense {
    return new RecurringExpense(props);
  }

  get id(): string {
    return this.props.id;
  }

  get context(): FinancialContext {
    return this.props.context;
  }

  get type(): TransactionType {
    return this.props.type;
  }

  get isExpense(): boolean {
    return this.props.type === 'expense';
  }

  get isCanceled(): boolean {
    return this.props.canceledAt !== null;
  }

  /** No casal, quem "pagou" os lançamentos gerados (sempre quem criou). */
  get paidByUserId(): string | null {
    return this.props.context.kind === 'household' ? this.props.createdByUserId : null;
  }

  /**
   * Mudanças valem a partir da próxima cobrança **ainda não gerada** (inclusive a deste mês, se
   * ainda não saiu); lançamentos gerados nunca mudam. Trocar o dia recalcula o cursor dentro do
   * mesmo mês ainda não cobrado (nunca cobra duas vezes um mês, nunca volta antes do início).
   * O início só muda enquanto nada foi gerado.
   */
  revise(
    changes: RecurringChanges,
    deps: { readonly category: Category; readonly today: CivilDate },
  ): RecurringExpense {
    const p = this.props;
    const { today } = deps;
    if (this.isCanceled) {
      throw ValidationError.field('id', 'Recorrente cancelado não pode ser alterado');
    }
    if (changes.type !== undefined && changes.type !== p.type) {
      throw ValidationError.field('type', RECURRING_TYPE_IMMUTABLE_MESSAGE);
    }
    if (p.context.kind === 'household' && changes.bank !== undefined) throw householdBank();
    validateCategory(deps.category, p.context, p.type, p.categoryId);

    const schedule = this.reschedule(changes, today);

    return new RecurringExpense({
      ...p,
      description:
        changes.description !== undefined
          ? validateDescription(changes.description)
          : p.description,
      amount:
        changes.amountCents !== undefined
          ? Money.positive(changes.amountCents, 'amountCents')
          : p.amount,
      categoryId: deps.category.id,
      paymentMethod: changes.paymentMethod !== undefined ? changes.paymentMethod : p.paymentMethod,
      bank: changes.bank !== undefined ? validateBank(changes.bank) : p.bank,
      ...schedule,
    });
  }

  /**
   * Agenda (dia, início e cursor) depois de uma mudança de `dayOfMonth`/`startsOn` — a mesma
   * regra do `revise` e da prévia (`PreviewRecurringSchedule`). Sem mudança de agenda, o cursor
   * fica onde está. O mês do cursor nunca foi cobrado; sem cobranças, o limite inferior é
   * max(início, criação) — nunca cobra duas vezes um mês nem volta antes do início.
   */
  reschedule(
    changes: Pick<RecurringChanges, 'dayOfMonth' | 'startsOn'>,
    today: CivilDate,
  ): { dayOfMonth: number; startsOn: CivilDate; nextChargeOn: CivilDate } {
    const p = this.props;
    let startsOn = p.startsOn;
    if (changes.startsOn !== undefined && !changes.startsOn.equals(p.startsOn)) {
      if (p.lastChargedOn !== null) {
        throw ValidationError.field(
          'startsOn',
          'O início não muda depois do primeiro lançamento gerado',
        );
      }
      startsOn = validateStart(changes.startsOn, today);
    }
    const dayOfMonth =
      changes.dayOfMonth !== undefined ? validateDay(changes.dayOfMonth) : p.dayOfMonth;
    const scheduleChanged = dayOfMonth !== p.dayOfMonth || !startsOn.equals(p.startsOn);
    const lower =
      p.lastChargedOn !== null ? p.nextChargeOn.yearMonth.firstDay : maxDate(startsOn, p.createdOn);
    return {
      dayOfMonth,
      startsOn,
      nextChargeOn: scheduleChanged ? firstChargeOnOrAfter(lower, dayOfMonth) : p.nextChargeOn,
    };
  }

  /** Próximas `count` datas de cobrança a partir do cursor (nenhuma se cancelado). */
  upcomingCharges(count: number): CivilDate[] {
    if (this.isCanceled) return [];
    return chargesFrom(this.props.nextChargeOn, this.props.dayOfMonth, count);
  }

  /**
   * Cobrança deste recorrente em `month` que **ainda não foi gerada** (`null` se nenhuma), na
   * mesma agenda da geração (`dueCharges`): o cursor e, depois dele, uma por mês no dia de
   * cobrança (mês curto → último dia). Mês anterior ao do cursor já foi cobrado (ou é anterior
   * ao início/criação, sem retroativo) → `null`. Cancelado → `null`.
   */
  chargeInMonth(month: YearMonth): CivilDate | null {
    if (this.isCanceled) return null;
    const cursor = this.props.nextChargeOn;
    const cmp = cursor.yearMonth.compare(month);
    if (cmp > 0) return null;
    return cmp === 0 ? cursor : chargeDateIn(month, this.props.dayOfMonth);
  }

  /**
   * Parte de `viewerUserId` em cada cobrança do casal (ADR 0011): quem criou é quem paga os
   * gerados e arca com o centavo ímpar; o outro membro, `floor(valor/2)`. Pessoal → `null`.
   */
  shareOf(viewerUserId: string): Money | null {
    if (this.props.context.kind !== 'household') return null;
    const { payerShare, otherShare } = this.props.amount.splitHalf();
    return this.paidByUserId === viewerUserId ? payerShare : otherShare;
  }

  /** Idempotente: cancelar de novo mantém a data original. */
  cancel(now: Date): RecurringExpense {
    return this.isCanceled ? this : new RecurringExpense({ ...this.props, canceledAt: now });
  }

  /**
   * Cobranças vencidas até `today` (inclusive), em ordem, e o recorrente com o cursor avançado.
   * Cancelado → nada.
   */
  dueCharges(today: CivilDate): { dates: CivilDate[]; next: RecurringExpense } {
    if (this.isCanceled) return { dates: [], next: this };
    const dates: CivilDate[] = [];
    let cursor = this.props.nextChargeOn;
    while (!cursor.isAfter(today) && dates.length < MAX_CHARGES_PER_RUN) {
      dates.push(cursor);
      cursor = chargeDateIn(cursor.yearMonth.next(), this.props.dayOfMonth);
    }
    const last = dates.at(-1);
    if (!last) return { dates, next: this };
    return {
      dates,
      next: new RecurringExpense({
        ...this.props,
        nextChargeOn: cursor,
        lastChargedOn: last,
        generatedCount: this.props.generatedCount + dates.length,
      }),
    };
  }

  /**
   * Lançamento normal da cobrança de `date` (com o vínculo ao recorrente e ao mês). `registeredBy`
   * = usuário da transação que gera (RLS: só se lança em nome próprio) — no pessoal é o dono; no
   * casal, quem disparou a geração (a rotina usa quem criou). `paid_by` é sempre quem criou.
   */
  chargeTransaction(id: string, date: CivilDate, registeredBy: string): Transaction {
    const p = this.props;
    return Transaction.restore({
      id,
      context: p.context,
      type: p.type,
      amount: p.amount,
      occurredOn: date,
      description: p.description,
      paymentMethod: p.paymentMethod,
      bank: p.bank,
      categoryId: p.categoryId,
      paidByUserId: this.paidByUserId,
      createdByUserId: registeredBy,
      installment: null,
      recurrence: { recurringId: p.id, month: date.yearMonth },
    });
  }
}

/** Resumo mensal de uma lista de recorrentes (cabeçalho da tela; o front não calcula). */
export interface RecurringMonthlySummary {
  /** Σ valor das **despesas** ativas que já começaram (`startsOn` ≤ hoje). */
  readonly monthlyTotal: Money;
  /** Σ valor das **receitas** ativas que já começaram (só pessoais; casal → 0). */
  readonly monthlyIncome: Money;
  /**
   * Só quando a lista é de um casal: a parte de quem pergunta, somada **recorrente a
   * recorrente** com a regra 50/50 (ADR 0011) — quem criou é quem paga os gerados e arca com o
   * centavo ímpar (`ceil`); o outro membro deve `floor(valor/2)`. `null` fora do casal.
   */
  readonly yourShare: Money | null;
}

/**
 * Resumo de `list` (já filtrada pelo scope/contexto). Cancelados e os que começam depois de
 * hoje ficam de fora (inclusive quando a lista traz `status=all`). A metade é por recorrente,
 * não `floor(total/2)`: com dois valores ímpares pagos por pessoas diferentes, cada uma arca
 * com o centavo do seu — igual ao que os lançamentos gerados vão somar no saldo.
 */
export function summarizeRecurring(
  list: readonly RecurringExpense[],
  options: {
    readonly today: CivilDate;
    readonly viewerUserId: string;
    readonly householdView: boolean;
  },
): RecurringMonthlySummary {
  const active = list.filter((r) => !r.isCanceled && !r.props.startsOn.isAfter(options.today));
  const counted = active.filter((r) => r.isExpense);
  const monthlyTotal = Money.sum(counted.map((r) => r.props.amount));
  const monthlyIncome = Money.sum(
    active.filter((r) => !r.isExpense && r.context.kind === 'personal').map((r) => r.props.amount),
  );
  if (!options.householdView) return { monthlyTotal, monthlyIncome, yourShare: null };
  const yourShare = Money.sum(
    counted
      .filter((r) => r.context.kind === 'household')
      .map((r) => r.shareOf(options.viewerUserId) ?? Money.ofCents(0)),
  );
  return { monthlyTotal, monthlyIncome, yourShare };
}

/** Uma cobrança prevista ("Previsto do mês"): ainda não gerada, nunca entra nos totais reais. */
export interface RecurringForecastCharge {
  readonly recurring: RecurringExpense;
  readonly chargeOn: CivilDate;
  readonly amount: Money;
  /** Casal: parte de quem vê (`shareOf`); pessoal: `null`. */
  readonly viewerShare: Money | null;
}

/**
 * Cobranças previstas de `month` (ADR 0027, "Previsto do mês"), por data: as que a geração
 * **ainda vai criar** nesse mês (`chargeInMonth`). Mês passado → nada (o que caiu já é
 * lançamento); corrente → o que falta gerar (inclusive hoje antes da rotina das 06:00); futuro
 * (até `MAX_START_MONTHS_AHEAD` meses à frente, o limite do seletor) → todas as do mês,
 * respeitando início e cancelamento.
 */
export function forecastCharges(
  list: readonly RecurringExpense[],
  options: { readonly month: YearMonth; readonly today: CivilDate; readonly viewerUserId: string },
): RecurringForecastCharge[] {
  const { month, today } = options;
  if (month.statusAt(today) === 'past') return [];
  if (month.compare(today.yearMonth.addMonths(MAX_START_MONTHS_AHEAD)) > 0) return [];
  const charges: RecurringForecastCharge[] = [];
  for (const recurring of list) {
    const chargeOn = recurring.chargeInMonth(month);
    if (!chargeOn) continue;
    charges.push({
      recurring,
      chargeOn,
      amount: recurring.props.amount,
      viewerShare: recurring.shareOf(options.viewerUserId),
    });
  }
  return charges.sort(
    (a, b) =>
      a.chargeOn.compare(b.chargeOn) ||
      a.recurring.props.description.localeCompare(b.recurring.props.description, 'pt-BR') ||
      a.recurring.id.localeCompare(b.recurring.id),
  );
}
