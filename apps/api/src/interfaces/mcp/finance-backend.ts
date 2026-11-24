/**
 * Adaptador MCP → casos de uso (ADR 0013/0021). Cada método chama o **mesmo caso de uso** da
 * rota HTTP correspondente, com o `AccessScope` do usuário autenticado (fixo na instância — a
 * tool nunca escolhe usuário/casal), valida a entrada com os schemas de `@repo/shared` (Zod nas
 * bordas) e devolve os mesmos DTOs. Erros de domínio/validação viram `McpUserError` (mensagem
 * pt-BR acionável para o modelo).
 */
import { McpUserError, type FinanceBackend } from '@repo/mcp';
import {
  createSettlementBodySchema,
  createTransactionBodySchema,
  listCategoriesQuerySchema,
  listTransactionsQuerySchema,
  searchQuerySchema,
  setBudgetBodySchema,
  updateTransactionBodySchema,
  dashboardQuerySchema,
} from '@repo/shared';
import { ZodError, type z } from 'zod';
import type { AccessScope } from '../../application/access-scope.js';
import type { SetBudget } from '../../application/use-cases/budgets/set-budget.js';
import type { ListCategories } from '../../application/use-cases/categories/list-categories.js';
import type { GetMonthlySummary } from '../../application/use-cases/dashboard/get-monthly-summary.js';
import type { GetSpendingByCategory } from '../../application/use-cases/dashboard/get-spending-by-category.js';
import type { GetMe } from '../../application/use-cases/get-me.js';
import type { GetHouseholdBalance } from '../../application/use-cases/households/get-household-balance.js';
import type { RegisterSettlement } from '../../application/use-cases/households/register-settlement.js';
import type { CreateTransaction } from '../../application/use-cases/transactions/create-transaction.js';
import type { DeleteTransaction } from '../../application/use-cases/transactions/delete-transaction.js';
import type { GetTransaction } from '../../application/use-cases/transactions/get-transaction.js';
import type { ListTransactions } from '../../application/use-cases/transactions/list-transactions.js';
import type { SearchTransactions } from '../../application/use-cases/transactions/search-transactions.js';
import type { UpdateTransaction } from '../../application/use-cases/transactions/update-transaction.js';
import { ConflictError, isDomainError } from '../../domain/errors.js';
import {
  budgetDto,
  categoryDto,
  decodeCursor,
  encodeCursor,
  householdBalanceDto,
  meDto,
  monthlySummaryDto,
  settlementDto,
  spendingByCategoryDto,
  transactionDto,
} from '../http/dto.js';

export interface McpUseCases {
  readonly getMe: GetMe;
  readonly listCategories: ListCategories;
  readonly createTransaction: CreateTransaction;
  readonly getTransaction: GetTransaction;
  readonly updateTransaction: UpdateTransaction;
  readonly deleteTransaction: DeleteTransaction;
  readonly listTransactions: ListTransactions;
  readonly searchTransactions: SearchTransactions;
  readonly getMonthlySummary: GetMonthlySummary;
  readonly getSpendingByCategory: GetSpendingByCategory;
  readonly setBudget: SetBudget;
  readonly getHouseholdBalance: GetHouseholdBalance;
  readonly registerSettlement: RegisterSettlement;
}

const FIELD_NAMES: Record<string, string> = {
  amountCents: 'amount_cents',
  occurredOn: 'occurred_on',
  paidByUserId: 'paid_by',
  categoryId: 'category',
  householdId: 'household',
  paymentMethod: 'payment_method',
  settledOn: 'settled_on',
  fromUserId: 'from',
  toUserId: 'to',
};

const field = (path: string): string => FIELD_NAMES[path] ?? path;

/** Erro de domínio/validação → mensagem para o modelo; o resto sobe (log genérico). */
function toUserError(error: unknown): unknown {
  if (error instanceof ZodError) {
    return new McpUserError(
      'Alguns campos estão inválidos.',
      error.issues.map((i) => ({ field: field(i.path.join('.')), message: i.message })),
    );
  }
  if (isDomainError(error)) {
    const issues = 'issues' in error ? (error.issues as { field: string; message: string }[]) : [];
    const message =
      error instanceof ConflictError || error.code !== 'not_found'
        ? error.message
        : `${error.message} (ou não está visível para você). Confira o id com list_transactions/search_transactions.`;
    return new McpUserError(
      message,
      issues.map((i) => ({ field: field(i.field), message: i.message })),
    );
  }
  return error;
}

async function guard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw toUserError(error);
  }
}

const parse = <S extends z.ZodType>(schema: S, value: unknown): z.output<S> => schema.parse(value);

export function createFinanceBackend(uc: McpUseCases, scope: AccessScope): FinanceBackend {
  return {
    me: () =>
      guard(async () => {
        const me = meDto(await uc.getMe.execute(scope));
        return { userId: me.id, displayName: me.displayName, households: me.households };
      }),

    listCategories: (input) =>
      guard(async () => {
        const q = parse(listCategoriesQuerySchema, { ...input, includeArchived: 'false' });
        return (await uc.listCategories.execute(scope, q)).map(categoryDto);
      }),

    createTransaction: (body) =>
      guard(async () => {
        const valid = parse(createTransactionBodySchema, body);
        return (await uc.createTransaction.execute(scope, valid)).map(transactionDto);
      }),

    getTransaction: (id) =>
      guard(async () => transactionDto(await uc.getTransaction.execute(scope, id))),

    updateTransaction: (id, body) =>
      guard(async () => {
        const valid = parse(updateTransactionBodySchema, body);
        return transactionDto(await uc.updateTransaction.execute(scope, id, valid));
      }),

    deleteTransaction: (id, deleteScope) =>
      guard(() => uc.deleteTransaction.execute(scope, id, deleteScope)),

    listTransactions: (query) =>
      guard(async () => {
        const q = parse(listTransactionsQuerySchema, query);
        const cursor = decodeCursor(q.cursor);
        if (q.cursor && !cursor)
          throw new McpUserError('Cursor inválido; liste de novo sem cursor.');
        const page = await uc.listTransactions.execute(scope, {
          context: q.context,
          householdId: q.householdId,
          from: q.from,
          to: q.to,
          categoryId: q.categoryId,
          type: q.type,
          paymentMethod: q.paymentMethod,
          paidByUserId: q.paidByUserId,
          search: q.q,
          cursor,
          limit: q.limit,
        });
        return { items: page.items.map(transactionDto), nextCursor: encodeCursor(page.nextCursor) };
      }),

    searchTransactions: (input) =>
      guard(async () => {
        const q = parse(searchQuerySchema, input);
        const r = await uc.searchTransactions.execute(scope, { query: q.q, limit: q.limit });
        return {
          query: r.query,
          total: r.total,
          personal: { total: r.personal.total, items: r.personal.items.map(transactionDto) },
          households: r.households.map((g) => ({
            householdId: g.householdId,
            householdName: g.householdName,
            total: g.total,
            items: g.items.map(transactionDto),
          })),
        };
      }),

    getMonthlySummary: (input) =>
      guard(async () =>
        monthlySummaryDto(
          await uc.getMonthlySummary.execute(scope, parse(dashboardQuerySchema, input)),
        ),
      ),

    getSpendingByCategory: (input) =>
      guard(async () =>
        spendingByCategoryDto(
          await uc.getSpendingByCategory.execute(scope, parse(dashboardQuerySchema, input)),
        ),
      ),

    setBudget: (input) =>
      guard(async () =>
        budgetDto(await uc.setBudget.execute(scope, parse(setBudgetBodySchema, input))),
      ),

    getHouseholdBalance: (householdId) =>
      guard(async () =>
        householdBalanceDto(await uc.getHouseholdBalance.execute(scope, householdId)),
      ),

    registerSettlement: (householdId, body) =>
      guard(async () =>
        settlementDto(
          await uc.registerSettlement.execute(
            scope,
            householdId,
            parse(createSettlementBodySchema, body),
          ),
        ),
      ),
  };
}
