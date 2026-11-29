import type {
  BalanceStatusDto,
  BudgetDto,
  StartingBalanceDto,
  CategoryDto,
  CreateRecurringBody,
  CreateTransactionBody,
  DailyBreakdownDto,
  HouseholdBalanceDto,
  HouseholdSummaryDto,
  InstallmentPurchaseDto,
  IsoDate,
  ListRecurringQuery,
  ListRecurringResponse,
  ListTransactionsQuery,
  ListTransactionsResponse,
  MonthlySummaryDto,
  RecurringChangeResponse,
  RecurringDto,
  SearchResponse,
  SettlementDto,
  SpendingByCategoryDto,
  TransactionDto,
  TransactionType,
  UpdateRecurringBody,
  UpdateTransactionBody,
  UpdateTransactionResponse,
} from '@repo/shared';

/**
 * Porta do servidor MCP para a API (ADR 0013/0021). A API implementa cada método chamando o
 * **caso de uso** correspondente com o `AccessScope` do usuário autenticado (já embutido na
 * instância — o MCP nunca escolhe usuário/casal por conta própria). Entradas e saídas são os
 * DTOs de `@repo/shared`, os mesmos das rotas HTTP.
 */
export interface FinanceBackend {
  /** Usuário autenticado e casais dele (membros com nomes, na ordem de entrada). */
  me(): Promise<{
    userId: string;
    displayName: string;
    households: readonly HouseholdSummaryDto[];
  }>;
  listCategories(input: {
    context: 'personal' | 'household';
    householdId?: string;
    kind?: TransactionType;
  }): Promise<readonly CategoryDto[]>;
  /**
   * Cria categoria **pessoal** do usuário, sem cor (neutra; a cor se escolhe na tela Categorias). Nome repetido (mesma regra
   * da API) → `{ created: false, existing }`, sem criar.
   */
  createCategory(input: {
    kind: TransactionType;
    name: string;
    aliases?: readonly string[];
  }): Promise<{ created: true; category: CategoryDto } | { created: false; existing: CategoryDto }>;
  /** Renomeia/troca apelidos de uma categoria **pessoal** do usuário (casal → erro). */
  updateCategory(
    id: string,
    body: { name?: string; aliases?: readonly string[] },
  ): Promise<CategoryDto>;
  /** Exclui categoria **pessoal** criada pelo usuário e sem lançamentos; devolve o nome. */
  deleteCategory(id: string): Promise<{ name: string }>;
  createTransaction(body: CreateTransactionBody): Promise<readonly TransactionDto[]>;
  getTransaction(id: string): Promise<TransactionDto>;
  /** Com `body.scope` following/all altera várias parcelas; `updatedCount` = quantas. */
  updateTransaction(id: string, body: UpdateTransactionBody): Promise<UpdateTransactionResponse>;
  deleteTransaction(id: string, scope: 'this' | 'following'): Promise<readonly string[]>;
  listTransactions(query: ListTransactionsQuery): Promise<ListTransactionsResponse>;
  searchTransactions(input: { q: string; limit: number }): Promise<SearchResponse>;
  /** Compra parcelada inteira pelo `installment.groupId` (fora do escopo → não encontrada). */
  getInstallmentPurchase(groupId: string): Promise<InstallmentPurchaseDto>;
  getMonthlySummary(input: ContextMonthInput): Promise<MonthlySummaryDto>;
  getSpendingByCategory(input: ContextMonthInput): Promise<SpendingByCategoryDto>;
  /** O mês dia a dia (`GET /api/dashboard/daily`): média por dia e estimativa do fim do mês. */
  getDailyBreakdown(input: ContextMonthInput): Promise<DailyBreakdownDto>;
  setBudget(input: {
    context: 'personal' | 'household';
    householdId?: string;
    categoryId: string;
    month: string;
    amountCents: number;
  }): Promise<BudgetDto>;
  getHouseholdBalance(householdId: string): Promise<HouseholdBalanceDto>;
  registerSettlement(
    householdId: string,
    body: {
      fromUserId: string;
      toUserId: string;
      amountCents: number;
      settledOn: IsoDate;
      note?: string;
    },
  ): Promise<SettlementDto>;
  /**
   * Gastos recorrentes (ADR 0027) visíveis ao usuário (pessoais dele + casal ativo) + resumo
   * (total mensal dos ativos já iniciados; "sua metade" só no casal).
   */
  listRecurring(query: ListRecurringQuery): Promise<ListRecurringResponse>;
  getRecurring(id: string): Promise<RecurringDto>;
  /** Só despesa de valor fixo; devolve também o lançamento gerado na hora (se a cobrança é hoje). */
  createRecurring(body: CreateRecurringBody): Promise<RecurringChangeResponse>;
  updateRecurring(id: string, body: UpdateRecurringBody): Promise<RecurringChangeResponse>;
  /** Cancela (para os próximos; os já lançados ficam). Idempotente. */
  cancelRecurring(id: string): Promise<RecurringDto>;
  /**
   * Status financeiro (ADR 0028): saldo transportado **só pessoal** de quem fala, do início até o
   * mês corrente (real + previsto do mês), ponto mais baixo e tabela mês a mês.
   */
  getBalanceStatus(): Promise<BalanceStatusDto>;
  /** Ponto de partida de quem fala (`null` = não definido). Mesmo caso de uso da rota GET. */
  getStartingBalance(): Promise<StartingBalanceDto | null>;
  /** Cria ou substitui o ponto de partida de quem fala (`amountCents` com sinal; data até hoje). */
  setStartingBalance(body: { date: IsoDate; amountCents: number }): Promise<StartingBalanceDto>;
  /** Remove o ponto de partida de quem fala (idempotente). */
  clearStartingBalance(): Promise<void>;
}

export interface ContextMonthInput {
  readonly context: 'personal' | 'household';
  readonly householdId?: string;
  readonly month?: string;
}

/** Contexto de uma requisição MCP autenticada. */
export interface McpContext {
  readonly backend: FinanceBackend;
  /** `false` = conexão/token só de leitura (escopo `mcp:read` / `read`). */
  readonly canWrite: boolean;
  /** "Hoje" no fuso America/Sao_Paulo (`YYYY-MM-DD`), do `Clock` da API. */
  readonly today: IsoDate;
  /** Erros inesperados (sem argumentos/valores — a API loga só o tipo). */
  readonly onError?: (tool: string, error: unknown) => void;
}

/**
 * Erro "do usuário" (regra de negócio, validação, não encontrado): a mensagem é segura para o
 * modelo e acionável. A API converte os erros de domínio nisto.
 */
export class McpUserError extends Error {
  constructor(
    message: string,
    readonly issues: readonly { field: string; message: string }[] = [],
  ) {
    super(message);
    this.name = 'McpUserError';
  }
}
