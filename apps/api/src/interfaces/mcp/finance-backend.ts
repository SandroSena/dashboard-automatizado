/**
 * Adaptador MCP → casos de uso (ADR 0013/0021). Cada método chama o **mesmo caso de uso** da
 * rota HTTP correspondente, com o `AccessScope` do usuário autenticado (fixo na instância — a
 * tool nunca escolhe usuário/casal), valida a entrada com os schemas de `@repo/shared` (Zod nas
 * bordas) e devolve os mesmos DTOs. Erros de domínio/validação viram `McpUserError` (mensagem
 * pt-BR acionável para o modelo).
 */
import { McpUserError, type FinanceBackend } from '@repo/mcp';
import {
  aliasesSchema,
  categoryNameSchema,
  createRecurringBodySchema,
  createSettlementBodySchema,
  createTransactionBodySchema,
  installmentGroupParamSchema,
  idParamSchema,
  listCategoriesQuerySchema,
  listRecurringQuerySchema,
  listTransactionsQuerySchema,
  searchQuerySchema,
  setBudgetBodySchema,
  setStartingBalanceBodySchema,
  updateCategoryBodySchema,
  updateRecurringBodySchema,
  updateTransactionBodySchema,
  dashboardQuerySchema,
  transactionTypeSchema,
} from '@repo/shared';
import { z, ZodError } from 'zod';
import type { AccessScope } from '../../application/access-scope.js';
import type { GetBalanceStatus } from '../../application/use-cases/balance-status/get-balance-status.js';
import type {
  DeleteStartingBalance,
  GetStartingBalance,
  SetStartingBalance,
} from '../../application/use-cases/balance-status/starting-balance.js';
import type { SetBudget } from '../../application/use-cases/budgets/set-budget.js';
import type { CreateCategory } from '../../application/use-cases/categories/create-category.js';
import type { DeleteCategory } from '../../application/use-cases/categories/delete-category.js';
import type { ListCategories } from '../../application/use-cases/categories/list-categories.js';
import type { UpdateCategory } from '../../application/use-cases/categories/update-category.js';
import type { GetDailyBreakdown } from '../../application/use-cases/dashboard/get-daily-breakdown.js';
import type { GetMonthlySummary } from '../../application/use-cases/dashboard/get-monthly-summary.js';
import type { GetSpendingByCategory } from '../../application/use-cases/dashboard/get-spending-by-category.js';
import type { GetMe } from '../../application/use-cases/get-me.js';
import type { GetHouseholdBalance } from '../../application/use-cases/households/get-household-balance.js';
import type { RegisterSettlement } from '../../application/use-cases/households/register-settlement.js';
import type { CancelRecurringExpense } from '../../application/use-cases/recurring/cancel-recurring-expense.js';
import type { CreateRecurringExpense } from '../../application/use-cases/recurring/create-recurring-expense.js';
import type { GetRecurringExpense } from '../../application/use-cases/recurring/get-recurring-expense.js';
import type { ListRecurringExpenses } from '../../application/use-cases/recurring/list-recurring-expenses.js';
import type { UpdateRecurringExpense } from '../../application/use-cases/recurring/update-recurring-expense.js';
import type { CreateTransaction } from '../../application/use-cases/transactions/create-transaction.js';
import type { DeleteTransaction } from '../../application/use-cases/transactions/delete-transaction.js';
import type { GetInstallmentPurchase } from '../../application/use-cases/transactions/get-installment-purchase.js';
import type { GetTransaction } from '../../application/use-cases/transactions/get-transaction.js';
import type { ListTransactions } from '../../application/use-cases/transactions/list-transactions.js';
import type { SearchTransactions } from '../../application/use-cases/transactions/search-transactions.js';
import type { UpdateTransaction } from '../../application/use-cases/transactions/update-transaction.js';
import { ConflictError, ForbiddenError, isDomainError } from '../../domain/errors.js';
import {
  balanceStatusDto,
  budgetDto,
  categoryDto,
  decodeCursor,
  encodeCursor,
  householdBalanceDto,
  meDto,
  installmentPurchaseDto,
  monthlySummaryDto,
  recurringChangeDto,
  recurringDto,
  recurringListDto,
  dailyBreakdownDto,
  searchDto,
  settlementDto,
  spendingByCategoryDto,
  startingBalanceDto,
  transactionDto,
} from '../http/dto.js';

export interface McpUseCases {
  readonly getMe: GetMe;
  readonly listCategories: ListCategories;
  readonly createCategory: CreateCategory;
  readonly updateCategory: UpdateCategory;
  readonly deleteCategory: DeleteCategory;
  readonly createTransaction: CreateTransaction;
  readonly getTransaction: GetTransaction;
  readonly updateTransaction: UpdateTransaction;
  readonly deleteTransaction: DeleteTransaction;
  readonly listTransactions: ListTransactions;
  readonly searchTransactions: SearchTransactions;
  readonly getInstallmentPurchase: GetInstallmentPurchase;
  readonly getMonthlySummary: GetMonthlySummary;
  readonly getSpendingByCategory: GetSpendingByCategory;
  readonly getDailyBreakdown: GetDailyBreakdown;
  readonly setBudget: SetBudget;
  readonly getHouseholdBalance: GetHouseholdBalance;
  readonly registerSettlement: RegisterSettlement;
  readonly createRecurring: CreateRecurringExpense;
  readonly updateRecurring: UpdateRecurringExpense;
  readonly cancelRecurring: CancelRecurringExpense;
  readonly listRecurring: ListRecurringExpenses;
  readonly getRecurring: GetRecurringExpense;
  readonly getBalanceStatus: GetBalanceStatus;
  readonly getStartingBalance: GetStartingBalance;
  readonly setStartingBalance: SetStartingBalance;
  readonly deleteStartingBalance: DeleteStartingBalance;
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
  dayOfMonth: 'day_of_month',
  startsOn: 'starts_on',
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
        : error.message === 'Recorrente não encontrado'
          ? `${error.message} (ou não está visível para você). Confira o id com list_recurring.`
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

/**
 * Criação pelo MCP: sempre pessoal e sem cor (nasce neutra; a cor se escolhe na tela Categorias). Mesmos primitivos do
 * `createCategoryBodySchema` da rota HTTP.
 */
const mcpCreateCategorySchema = z.object({
  kind: transactionTypeSchema,
  name: categoryNameSchema,
  aliases: aliasesSchema.optional(),
});

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const problemCode = (error: unknown): string | undefined =>
  error instanceof ConflictError ? error.problemCode : undefined;

/** Erros das tools de categoria com mensagens próprias (o resto segue `toUserError`). */
function categoryError(error: unknown, name?: string): unknown {
  const code = problemCode(error);
  if (code === 'category_name_taken') {
    return new McpUserError(
      `Já existe uma categoria pessoal ativa chamada "${name ?? ''}". Escolha outro nome.`,
    );
  }
  if (code === 'category_is_default') {
    return new McpUserError(
      'Esta é uma categoria padrão do Finanças e não pode ser excluída. Dá para arquivá-la pela tela Categorias do app (some das listas e o histórico continua).',
    );
  }
  if (code === 'category_has_transactions') {
    return new McpUserError(
      'Esta categoria tem lançamentos, então não pode ser excluída. Dá para arquivá-la pela tela Categorias do app (some das listas e os lançamentos continuam nela), ou mover os lançamentos para outra categoria antes.',
    );
  }
  if (code === 'category_has_recurring') {
    return new McpUserError(
      'Esta categoria é usada por um gasto recorrente, então não pode ser excluída. Dá para arquivá-la pela tela Categorias do app, ou trocar a categoria do recorrente (update_recurring) antes.',
    );
  }
  if (error instanceof ForbiddenError) return new McpUserError(error.message);
  if (isDomainError(error) && error.code === 'not_found') {
    return new McpUserError(
      'Categoria não encontrada entre as suas categorias pessoais. Use list_categories para ver os nomes.',
    );
  }
  return toUserError(error);
}

async function guardCategory<T>(fn: () => Promise<T>, name?: string): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw categoryError(error, name);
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

    createCategory: (input) =>
      guardCategory(async () => {
        const valid = parse(mcpCreateCategorySchema, input);
        try {
          const created = await uc.createCategory.execute(scope, {
            context: 'personal',
            kind: valid.kind,
            name: valid.name,
            aliases: valid.aliases,
          });
          return { created: true as const, category: categoryDto(created) };
        } catch (error) {
          if (problemCode(error) !== 'category_name_taken') throw error;
          // Mesma regra do índice único (tipo + nome sem diferenciar maiúsculas, ativas).
          const existing = (
            await uc.listCategories.execute(scope, { context: 'personal', kind: valid.kind })
          ).find((c) => sameName(c.name, valid.name));
          if (!existing) throw error;
          return { created: false as const, existing: categoryDto(existing) };
        }
      }),

    updateCategory: (id, body) =>
      guardCategory(async () => {
        const valid = parse(updateCategoryBodySchema, body);
        return categoryDto(
          await uc.updateCategory.execute(scope, id, valid, { personalOnly: true }),
        );
      }, body.name),

    deleteCategory: (id) =>
      guardCategory(() => uc.deleteCategory.execute(scope, id, { personalOnly: true })),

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
        const result = await uc.updateTransaction.execute(scope, id, valid);
        return { ...transactionDto(result), updatedCount: result.updatedCount };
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
          bank: q.bank,
          paidByUserId: q.paidByUserId,
          search: q.q,
          installments: q.installments,
          cursor,
          limit: q.limit,
        });
        return { items: page.items.map(transactionDto), nextCursor: encodeCursor(page.nextCursor) };
      }),

    searchTransactions: (input) =>
      guard(async () => {
        const q = parse(searchQuerySchema, input);
        return searchDto(
          await uc.searchTransactions.execute(scope, { query: q.q, limit: q.limit }),
        );
      }),

    getInstallmentPurchase: (groupId) =>
      guard(async () => {
        const valid = parse(installmentGroupParamSchema, { groupId });
        return installmentPurchaseDto(
          await uc.getInstallmentPurchase.execute(scope, valid.groupId),
        );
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

    getDailyBreakdown: (input) =>
      guard(async () =>
        dailyBreakdownDto(
          await uc.getDailyBreakdown.execute(scope, parse(dashboardQuerySchema, input)),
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

    listRecurring: (query) =>
      guard(async () => {
        const q = parse(listRecurringQuerySchema, query);
        return recurringListDto(await uc.listRecurring.execute(scope, q));
      }),

    getRecurring: (id) =>
      guard(async () => {
        const valid = parse(idParamSchema, { id });
        return recurringDto(await uc.getRecurring.execute(scope, valid.id));
      }),

    createRecurring: (body) =>
      guard(async () =>
        recurringChangeDto(
          await uc.createRecurring.execute(scope, parse(createRecurringBodySchema, body)),
        ),
      ),

    updateRecurring: (id, body) =>
      guard(async () => {
        const valid = parse(idParamSchema, { id });
        return recurringChangeDto(
          await uc.updateRecurring.execute(scope, valid.id, parse(updateRecurringBodySchema, body)),
        );
      }),

    cancelRecurring: (id) =>
      guard(async () => {
        const valid = parse(idParamSchema, { id });
        return recurringDto(await uc.cancelRecurring.execute(scope, valid.id));
      }),

    // Só pessoal de quem fala (o scope do token); sem entrada do cliente.
    getBalanceStatus: () =>
      guard(async () => balanceStatusDto(await uc.getBalanceStatus.execute(scope))),

    // Ponto de partida (ADR 0028): sempre o de quem fala (dono = scope do token).
    getStartingBalance: () =>
      guard(async () => {
        const sb = await uc.getStartingBalance.execute(scope);
        return sb ? startingBalanceDto(sb) : null;
      }),

    setStartingBalance: (body) =>
      guard(async () =>
        startingBalanceDto(
          await uc.setStartingBalance.execute(scope, parse(setStartingBalanceBodySchema, body)),
        ),
      ),

    clearStartingBalance: () => guard(() => uc.deleteStartingBalance.execute(scope)),
  };
}
