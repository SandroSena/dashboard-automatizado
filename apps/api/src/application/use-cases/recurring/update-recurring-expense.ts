import { CivilDate } from '../../../domain/civil-date.js';
import { ConflictError, NotFoundError } from '../../../domain/errors.js';
import type { RecurringChanges } from '../../../domain/recurring-expense.js';
import type { Bank, PaymentMethod } from '../../../domain/transaction.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock, IdGenerator } from '../../ports/system.js';
import { todayIn } from '../../support.js';
import { chargeDue, type RecurringChangeResult } from './recurring-view.js';

export interface UpdateRecurringExpenseInput {
  /** Só conferência: o tipo é imutável (diferente do atual → erro de validação). */
  readonly type?: 'expense' | 'income' | undefined;
  readonly description?: string | undefined;
  readonly amountCents?: number | undefined;
  readonly categoryId?: string | undefined;
  readonly paymentMethod?: PaymentMethod | null | undefined;
  readonly bank?: Bank | undefined;
  readonly dayOfMonth?: number | undefined;
  readonly startsOn?: string | undefined;
}

export const recurringCanceled = (): ConflictError =>
  new ConflictError(
    'Este recorrente foi cancelado e não pode mais ser alterado.',
    undefined,
    'recurring_canceled',
  );

/**
 * Altera um recorrente: vale a partir da próxima cobrança **ainda não gerada** (inclusive a
 * deste mês, se ainda não saiu); lançamentos já gerados nunca mudam. Trocar o dia para um dia
 * que já passou no mês ainda não cobrado gera essa cobrança na hora. No casal, qualquer membro
 * ativo altera (decisão do usuário); os lançamentos continuam pagos por quem criou.
 */
export class UpdateRecurringExpense {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    id: string,
    input: UpdateRecurringExpenseInput,
  ): Promise<RecurringChangeResult> {
    const today = todayIn(this.clock);
    return await this.uow.run(scope, async (repos) => {
      const current = await repos.recurring.lockById(scope, id);
      if (!current) throw new NotFoundError('Recorrente');
      if (current.isCanceled) throw recurringCanceled();
      const category = await repos.categories.findById(
        scope,
        input.categoryId ?? current.props.categoryId,
      );
      if (!category) throw new NotFoundError('Categoria');

      const changes: RecurringChanges = {
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.amountCents !== undefined ? { amountCents: input.amountCents } : {}),
        ...(input.paymentMethod !== undefined ? { paymentMethod: input.paymentMethod } : {}),
        ...(input.bank !== undefined ? { bank: input.bank } : {}),
        ...(input.dayOfMonth !== undefined ? { dayOfMonth: input.dayOfMonth } : {}),
        ...(input.startsOn !== undefined
          ? { startsOn: CivilDate.parse(input.startsOn, 'startsOn') }
          : {}),
      };
      const revised = current.revise(changes, { category, today });
      await repos.recurring.save(scope, revised);
      const { recurring, generated } = await chargeDue(repos, scope, revised, today, this.ids);
      return {
        recurring,
        category,
        generated: generated.map((transaction) => ({ transaction, category })),
      };
    });
  }
}
