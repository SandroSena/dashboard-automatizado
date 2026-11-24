import { CivilDate } from '../../../domain/civil-date.js';
import type { FinancialContext } from '../../../domain/context.js';
import type { PaymentMethod, TransactionType } from '../../../domain/transaction.js';
import type { AccessScope } from '../../access-scope.js';
import type { TransactionFilter, UnitOfWork } from '../../ports/repositories.js';
import { resolveContext } from '../../support.js';
import { withCategories, type TransactionView } from './transaction-view.js';

export interface TransactionCursor {
  readonly occurredOn: string;
  readonly id: string;
}

export interface ListTransactionsInput {
  /** `all` = pessoal + casais do scope. */
  readonly context: 'all' | 'personal' | 'household';
  readonly householdId?: string | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly categoryId?: string | undefined;
  readonly type?: TransactionType | undefined;
  readonly paymentMethod?: PaymentMethod | undefined;
  readonly search?: string | undefined;
  readonly cursor?: TransactionCursor | undefined;
  readonly limit: number;
}

export interface TransactionPage {
  readonly items: TransactionView[];
  readonly nextCursor: TransactionCursor | null;
}

/** Lista por data desc (keyset), com filtros. Só o que o scope vê. */
export class ListTransactions {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope, input: ListTransactionsInput): Promise<TransactionPage> {
    const context: FinancialContext | undefined =
      input.context === 'all'
        ? undefined
        : resolveContext(scope, { context: input.context, householdId: input.householdId });
    const filter: TransactionFilter = {
      ...(context ? { context } : {}),
      ...(input.from ? { from: CivilDate.parse(input.from, 'from') } : {}),
      ...(input.to ? { to: CivilDate.parse(input.to, 'to') } : {}),
      ...(input.categoryId ? { categoryId: input.categoryId } : {}),
      ...(input.type ? { type: input.type } : {}),
      ...(input.paymentMethod ? { paymentMethod: input.paymentMethod } : {}),
      ...(input.search ? { search: input.search } : {}),
      ...(input.cursor
        ? {
            cursor: {
              occurredOn: CivilDate.parse(input.cursor.occurredOn, 'cursor'),
              id: input.cursor.id,
            },
          }
        : {}),
      limit: input.limit + 1,
    };

    return await this.uow.run(scope, async (repos) => {
      const rows = await repos.transactions.list(scope, filter);
      const page = rows.slice(0, input.limit);
      const last = page.at(-1);
      return {
        items: await withCategories(repos, scope, page),
        nextCursor:
          rows.length > input.limit && last
            ? { occurredOn: last.props.occurredOn.toString(), id: last.id }
            : null,
      };
    });
  }
}
