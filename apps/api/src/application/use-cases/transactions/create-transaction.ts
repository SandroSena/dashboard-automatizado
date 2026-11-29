import { CivilDate } from '../../../domain/civil-date.js';
import { NotFoundError } from '../../../domain/errors.js';
import {
  Transaction,
  type Bank,
  type NewTransactionContext,
  type PaymentMethod,
  type TransactionType,
} from '../../../domain/transaction.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { IdGenerator } from '../../ports/system.js';
import { requireHousehold, resolveContext, type ContextInput } from '../../support.js';
import type { TransactionView } from './transaction-view.js';

export interface CreateTransactionInput extends ContextInput {
  readonly type: TransactionType;
  readonly amountCents: number;
  readonly categoryId: string;
  readonly occurredOn: string;
  readonly description: string;
  readonly paymentMethod?: PaymentMethod | null | undefined;
  /** Obrigatório no pessoal (todas as parcelas recebem o mesmo); proibido no casal. */
  readonly bank?: Bank | undefined;
  /** Obrigatório no casal (membro ativo). */
  readonly paidByUserId?: string | undefined;
  /** 2–120: gera N lançamentos mensais vinculados. */
  readonly installments?: number | undefined;
}

/**
 * Lança uma receita/despesa pessoal ou uma despesa do casal (ADR 0011). Parcelado ("10x"):
 * N lançamentos mensais com o mesmo `installment_group_id`, resto dos centavos na 1ª parcela,
 * mesmo dia ou o último dia do mês.
 */
export class CreateTransaction {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
  ) {}

  async execute(scope: AccessScope, input: CreateTransactionInput): Promise<TransactionView[]> {
    const context = resolveContext(scope, input);
    const occurredOn = CivilDate.parse(input.occurredOn, 'occurredOn');

    return await this.uow.run(scope, async (repos) => {
      let txContext: NewTransactionContext;
      if (context.kind === 'household') {
        const household = await requireHousehold(repos, scope, context.householdId);
        txContext = { kind: 'household', household, paidByUserId: input.paidByUserId ?? '' };
      } else {
        txContext = { kind: 'personal', ownerId: scope.userId };
      }

      const category = await repos.categories.findById(scope, input.categoryId);
      if (!category) throw new NotFoundError('Categoria');

      const base = {
        type: input.type,
        amountCents: input.amountCents,
        occurredOn,
        description: input.description,
        paymentMethod: input.paymentMethod ?? null,
        bank: input.bank,
        category,
        createdByUserId: scope.userId,
      };
      const created =
        input.installments !== undefined
          ? Transaction.createInstallments(
              txContext,
              { ...base, count: input.installments },
              { groupId: this.ids.next(), next: () => this.ids.next() },
            )
          : [Transaction.create(txContext, { ...base, id: this.ids.next() })];

      await repos.transactions.insertMany(scope, created);
      return created.map((transaction) => ({ transaction, category }));
    });
  }
}
