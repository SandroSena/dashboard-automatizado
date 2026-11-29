import type { Category } from './category.js';
import type { CivilDate, YearMonth } from './civil-date.js';
import type { FinancialContext } from './context.js';
import { ForbiddenError, ValidationError } from './errors.js';
import type { Household } from './household.js';
import { Money } from './money.js';

export type TransactionType = 'expense' | 'income';

export const PAYMENT_METHODS = [
  'pix',
  'debit',
  'credit',
  'cash',
  'boleto',
  'transfer',
  'other',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/**
 * Banco do lançamento **pessoal** (lista fixa). Obrigatório nos pessoais novos; o casal nunca tem
 * banco; pessoais antigos (anteriores ao campo) ficam `null`.
 */
export const BANKS = ['bradesco', 'itau', 'nubank', 'other'] as const;
export type Bank = (typeof BANKS)[number];

export function validateBank(bank: Bank | null | undefined): Bank {
  if (!bank || !(BANKS as readonly string[]).includes(bank)) {
    throw ValidationError.field('bank', 'Informe o banco');
  }
  return bank;
}

export const householdBank = (): ValidationError =>
  ValidationError.field('bank', 'Lançamento do casal não tem banco');

export const MAX_INSTALLMENTS = 120;
export const DESCRIPTION_MAX_LENGTH = 200;

export interface Installment {
  readonly groupId: string;
  readonly number: number;
  readonly total: number;
}

/** Vínculo de um lançamento gerado por um gasto recorrente (ADR 0027). */
export interface Recurrence {
  readonly recurringId: string;
  /** Mês da cobrança (unicidade `recurring_id` + mês no banco); não muda se a data for editada. */
  readonly month: YearMonth;
}

export interface TransactionProps {
  readonly id: string;
  readonly context: FinancialContext;
  readonly type: TransactionType;
  readonly amount: Money;
  readonly occurredOn: CivilDate;
  readonly description: string;
  readonly paymentMethod: PaymentMethod | null;
  /** Só pessoal; `null` no casal e nos pessoais antigos (anteriores ao campo). */
  readonly bank: Bank | null;
  readonly categoryId: string;
  /** Obrigatório no casal (quem pagou); sempre `null` no pessoal. */
  readonly paidByUserId: string | null;
  readonly createdByUserId: string;
  readonly installment: Installment | null;
  /** Gerado por um recorrente (`null`/ausente = lançamento comum). */
  readonly recurrence?: Recurrence | null;
}

export interface NewTransactionInput {
  readonly id: string;
  readonly type: TransactionType;
  readonly amountCents: number;
  readonly occurredOn: CivilDate;
  readonly description: string;
  readonly paymentMethod?: PaymentMethod | null;
  /** Obrigatório no pessoal; proibido no casal. */
  readonly bank?: Bank | null | undefined;
  readonly category: Category;
  readonly createdByUserId: string;
}

export interface TransactionChanges {
  readonly type?: TransactionType;
  readonly amountCents?: number;
  readonly occurredOn?: CivilDate;
  readonly description?: string;
  readonly paymentMethod?: PaymentMethod | null;
  /** Troca o banco (só pessoal); não volta a ficar vazio. */
  readonly bank?: Bank;
  readonly categoryId?: string;
  readonly paidByUserId?: string | null;
}

export type NewTransactionContext =
  | { readonly kind: 'personal'; readonly ownerId: string }
  | { readonly kind: 'household'; readonly household: Household; readonly paidByUserId: string };

export function validateDescription(description: string): string {
  const trimmed = description.trim();
  if (trimmed.length < 1 || trimmed.length > DESCRIPTION_MAX_LENGTH) {
    throw ValidationError.field(
      'description',
      `Descrição deve ter entre 1 e ${DESCRIPTION_MAX_LENGTH} caracteres`,
    );
  }
  return trimmed;
}

/**
 * Plano de parcelamento: N parcelas mensais no mesmo dia (ou último dia do mês), valor dividido
 * em centavos com o resto na 1ª parcela.
 */
export function planInstallments(
  total: Money,
  count: number,
  firstDate: CivilDate,
): { number: number; amount: Money; occurredOn: CivilDate }[] {
  if (!Number.isInteger(count) || count < 2 || count > MAX_INSTALLMENTS) {
    throw ValidationError.field('installments', `Parcelas devem ser de 2 a ${MAX_INSTALLMENTS}`);
  }
  return total.allocate(count).map((amount, i) => ({
    number: i + 1,
    amount,
    occurredOn: firstDate.addMonths(i),
  }));
}

export class Transaction {
  private constructor(readonly props: TransactionProps) {}

  /**
   * Regras (ADR 0011): pessoal só do próprio dono; casal só despesa, `paidBy` obrigatório e
   * membro, e só membros lançam. Categoria do mesmo contexto, do mesmo tipo e não arquivada.
   */
  static create(
    context: NewTransactionContext,
    input: NewTransactionInput,
    installment: Installment | null = null,
  ): Transaction {
    let financialContext: FinancialContext;
    let paidByUserId: string | null = null;
    let bank: Bank | null = null;

    if (context.kind === 'personal') {
      if (context.ownerId !== input.createdByUserId) {
        throw new ForbiddenError('Lançamento pessoal só pode ser feito pelo dono');
      }
      financialContext = { kind: 'personal', ownerId: context.ownerId };
      bank = validateBank(input.bank);
    } else {
      const { household } = context;
      if (!household.isMember(input.createdByUserId)) {
        throw new ForbiddenError('Só membros do casal podem lançar no casal');
      }
      if (input.type !== 'expense') {
        throw ValidationError.field('type', 'O casal só registra despesas');
      }
      if (!household.isMember(context.paidByUserId)) {
        throw ValidationError.field('paidByUserId', 'Quem pagou precisa ser membro do casal');
      }
      if (input.bank !== undefined && input.bank !== null) throw householdBank();
      financialContext = { kind: 'household', householdId: household.id };
      paidByUserId = context.paidByUserId;
    }

    const { category } = input;
    if (!category.belongsTo(financialContext)) {
      throw ValidationError.field('categoryId', 'Categoria não pertence a este contexto');
    }
    if (category.kind !== input.type) {
      throw ValidationError.field(
        'categoryId',
        input.type === 'expense' ? 'Categoria não é de despesa' : 'Categoria não é de receita',
      );
    }
    if (category.isArchived) {
      throw ValidationError.field('categoryId', 'Categoria arquivada');
    }

    return new Transaction({
      id: input.id,
      context: financialContext,
      type: input.type,
      amount: Money.positive(input.amountCents),
      occurredOn: input.occurredOn,
      description: validateDescription(input.description),
      paymentMethod: input.paymentMethod ?? null,
      bank,
      categoryId: category.id,
      paidByUserId,
      createdByUserId: input.createdByUserId,
      installment,
    });
  }

  /** "TV de 3 mil em 10x": N transações vinculadas pelo mesmo `groupId`. */
  static createInstallments(
    context: NewTransactionContext,
    input: Omit<NewTransactionInput, 'id'> & { readonly count: number },
    ids: { readonly groupId: string; readonly next: () => string },
  ): Transaction[] {
    return planInstallments(Money.positive(input.amountCents), input.count, input.occurredOn).map(
      (p) =>
        Transaction.create(
          context,
          { ...input, id: ids.next(), amountCents: p.amount.cents, occurredOn: p.occurredOn },
          { groupId: ids.groupId, number: p.number, total: input.count },
        ),
    );
  }

  /**
   * Edição de um lançamento existente (o contexto não muda). Revalida as mesmas regras de
   * `create`, com duas tolerâncias para o histórico: a categoria atual pode estar arquivada e
   * quem pagou pode ser ex-membro do casal — desde que não sejam alterados.
   */
  revise(
    changes: TransactionChanges,
    deps: { readonly category: Category; readonly household: Household | null },
  ): Transaction {
    const p = this.props;
    const type = changes.type ?? p.type;
    const { category, household } = deps;
    let paidByUserId = p.paidByUserId;

    if (p.context.kind === 'household') {
      if (!household || household.id !== p.context.householdId) {
        throw new ValidationError('Casal do lançamento não informado');
      }
      if (type !== 'expense') throw ValidationError.field('type', 'O casal só registra despesas');
      const next = changes.paidByUserId ?? p.paidByUserId;
      const unchanged = next === p.paidByUserId;
      if (!next || !(household.isMember(next) || (unchanged && household.wasMember(next)))) {
        throw ValidationError.field('paidByUserId', 'Quem pagou precisa ser membro do casal');
      }
      paidByUserId = next;
      if (changes.bank !== undefined) throw householdBank();
    } else if (changes.paidByUserId !== undefined && changes.paidByUserId !== null) {
      throw ValidationError.field('paidByUserId', 'Lançamento pessoal não tem "quem pagou"');
    }

    if (!category.belongsTo(p.context)) {
      throw ValidationError.field('categoryId', 'Categoria não pertence a este contexto');
    }
    if (category.kind !== type) {
      throw ValidationError.field(
        'categoryId',
        type === 'expense' ? 'Categoria não é de despesa' : 'Categoria não é de receita',
      );
    }
    if (category.isArchived && category.id !== p.categoryId) {
      throw ValidationError.field('categoryId', 'Categoria arquivada');
    }

    return new Transaction({
      ...p,
      type,
      amount: changes.amountCents !== undefined ? Money.positive(changes.amountCents) : p.amount,
      occurredOn: changes.occurredOn ?? p.occurredOn,
      description:
        changes.description !== undefined
          ? validateDescription(changes.description)
          : p.description,
      paymentMethod: changes.paymentMethod !== undefined ? changes.paymentMethod : p.paymentMethod,
      bank: changes.bank !== undefined ? validateBank(changes.bank) : p.bank,
      categoryId: category.id,
      paidByUserId,
    });
  }

  static restore(props: TransactionProps): Transaction {
    return new Transaction(props);
  }

  get id(): string {
    return this.props.id;
  }

  get amount(): Money {
    return this.props.amount;
  }

  get context(): FinancialContext {
    return this.props.context;
  }

  get categoryId(): string {
    return this.props.categoryId;
  }

  get isHousehold(): boolean {
    return this.props.context.kind === 'household';
  }

  /** Parte de `userId` numa despesa do casal (50/50; centavo ímpar com quem pagou). */
  shareOf(userId: string): Money {
    if (this.props.context.kind !== 'household') {
      throw new ValidationError('Divisão só se aplica a despesas do casal');
    }
    const { payerShare, otherShare } = this.props.amount.splitHalf();
    return this.props.paidByUserId === userId ? payerShare : otherShare;
  }
}
