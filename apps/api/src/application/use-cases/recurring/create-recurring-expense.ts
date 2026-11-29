import { CivilDate } from '../../../domain/civil-date.js';
import { NotFoundError, ValidationError } from '../../../domain/errors.js';
import {
  RECURRING_NOT_EXPENSE_MESSAGE,
  RecurringExpense,
  type NewRecurringContext,
} from '../../../domain/recurring-expense.js';
import type { Bank, PaymentMethod } from '../../../domain/transaction.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock, IdGenerator } from '../../ports/system.js';
import { requireHousehold, resolveContext, todayIn, type ContextInput } from '../../support.js';
import { chargeDue, type RecurringChangeResult } from './recurring-view.js';

export interface CreateRecurringExpenseInput extends ContextInput {
  /** Só `expense`; `income` → erro claro (receita nunca é recorrente). */
  readonly type?: 'expense' | 'income' | undefined;
  readonly description: string;
  readonly amountCents: number;
  readonly categoryId: string;
  readonly paymentMethod?: PaymentMethod | null | undefined;
  /** Obrigatório no pessoal; proibido no casal. */
  readonly bank?: Bank | undefined;
  readonly dayOfMonth: number;
  /** Padrão: hoje (São Paulo). Passado não gera meses passados. */
  readonly startsOn?: string | undefined;
}

/**
 * Cria um gasto recorrente (ADR 0027). Se a primeira cobrança é **hoje**, o lançamento sai já
 * na criação (mesma transação); datas anteriores nunca são preenchidas (sem retroativo). As
 * próximas ficam com a rotina diária.
 */
export class CreateRecurringExpense {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: CreateRecurringExpenseInput,
  ): Promise<RecurringChangeResult> {
    if (input.type === 'income') throw ValidationError.field('type', RECURRING_NOT_EXPENSE_MESSAGE);
    const context = resolveContext(scope, input);
    const today = todayIn(this.clock);
    const startsOn = input.startsOn ? CivilDate.parse(input.startsOn, 'startsOn') : today;

    return await this.uow.run(scope, async (repos) => {
      let ctx: NewRecurringContext;
      if (context.kind === 'household') {
        const household = await requireHousehold(repos, scope, context.householdId);
        ctx = { kind: 'household', household };
      } else {
        ctx = { kind: 'personal', ownerId: scope.userId };
      }
      const category = await repos.categories.findById(scope, input.categoryId);
      if (!category) throw new NotFoundError('Categoria');

      const created = RecurringExpense.create(ctx, {
        id: this.ids.next(),
        description: input.description,
        amountCents: input.amountCents,
        category,
        paymentMethod: input.paymentMethod ?? null,
        bank: input.bank,
        dayOfMonth: input.dayOfMonth,
        startsOn,
        createdByUserId: scope.userId,
        today,
        now: this.clock.now(),
      });
      await repos.recurring.insert(scope, created);
      const { recurring, generated } = await chargeDue(repos, scope, created, today, this.ids);
      return {
        recurring,
        category,
        generated: generated.map((transaction) => ({ transaction, category })),
      };
    });
  }
}
