import { CivilDate } from '../../../domain/civil-date.js';
import { NotFoundError } from '../../../domain/errors.js';
import type { Bank, PaymentMethod, TransactionType } from '../../../domain/transaction.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import { requireHousehold } from '../../support.js';
import type { TransactionView } from './transaction-view.js';

export interface UpdateTransactionInput {
  readonly type?: TransactionType | undefined;
  readonly amountCents?: number | undefined;
  readonly categoryId?: string | undefined;
  readonly occurredOn?: string | undefined;
  readonly description?: string | undefined;
  readonly paymentMethod?: PaymentMethod | null | undefined;
  /** Troca o banco — só pessoal (não aceita voltar a vazio; casal → erro de validação). */
  readonly bank?: Bank | undefined;
  readonly paidByUserId?: string | undefined;
}

/** Edita um lançamento (só este, também numa série parcelada). O contexto não muda. */
export class UpdateTransaction {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(
    scope: AccessScope,
    id: string,
    input: UpdateTransactionInput,
  ): Promise<TransactionView> {
    return await this.uow.run(scope, async (repos) => {
      const current = await repos.transactions.findById(scope, id);
      if (!current) throw new NotFoundError('Lançamento');
      const ctx = current.context;
      const household =
        ctx.kind === 'household' ? await requireHousehold(repos, scope, ctx.householdId) : null;
      const category = await repos.categories.findById(
        scope,
        input.categoryId ?? current.categoryId,
      );
      if (!category) throw new NotFoundError('Categoria');

      const updated = current.revise(
        {
          ...(input.type !== undefined ? { type: input.type } : {}),
          ...(input.amountCents !== undefined ? { amountCents: input.amountCents } : {}),
          ...(input.occurredOn !== undefined
            ? { occurredOn: CivilDate.parse(input.occurredOn, 'occurredOn') }
            : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.paymentMethod !== undefined ? { paymentMethod: input.paymentMethod } : {}),
          ...(input.bank !== undefined ? { bank: input.bank } : {}),
          ...(input.paidByUserId !== undefined ? { paidByUserId: input.paidByUserId } : {}),
        },
        { category, household },
      );
      await repos.transactions.update(scope, updated);
      return { transaction: updated, category };
    });
  }
}
