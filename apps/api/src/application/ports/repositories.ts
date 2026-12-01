/**
 * Portas de persistência. Regras:
 * - Implementações vivem em `infra/` (Drizzle) e rodam dentro de uma transação com RLS
 *   (`withScope`) aberta pelo `UnitOfWork`.
 * - **Todo método recebe o `AccessScope`** e filtra por ele, além do RLS (duas camadas).
 * - Recurso fora do scope é tratado como inexistente (`null` → 404).
 */
import type { Avatar } from '../../domain/avatar.js';
import type { Budget } from '../../domain/budget.js';
import type { Category } from '../../domain/category.js';
import type { CivilDate, Period, YearMonth } from '../../domain/civil-date.js';
import type { FinancialContext } from '../../domain/context.js';
import type { DefaultCategory } from '../../domain/default-categories.js';
import type { Household } from '../../domain/household.js';
import type { SettlementEntry } from '../../domain/household-balance.js';
import type { Invite } from '../../domain/invite.js';
import type { Money } from '../../domain/money.js';
import type { PersonalToken } from '../../domain/personal-token.js';
import type { RecurringExpense } from '../../domain/recurring-expense.js';
import type { Settlement } from '../../domain/settlement.js';
import type { StartingBalance } from '../../domain/starting-balance.js';
import type {
  Bank,
  PaymentMethod,
  Transaction,
  TransactionType,
} from '../../domain/transaction.js';
import type { AccessScope } from '../access-scope.js';

export interface UserProfile {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  /** Dica de primeiro uso do "Editar painel" dispensada (`null` = mostrar). */
  readonly dashboardHintDismissedAt: Date | null;
  /** Versão da foto de perfil (`updated_at`), `null` = sem foto. Nunca carrega os bytes. */
  readonly avatarUpdatedAt: Date | null;
}

export interface ProfileChanges {
  readonly displayName?: string;
  readonly dashboardHintDismissedAt?: Date;
}

export interface UserRepository {
  /** Perfil do próprio usuário do scope. */
  findProfile(scope: AccessScope): Promise<UserProfile | null>;
  /** Atualiza só os campos presentes (do próprio usuário do scope). */
  updateProfile(scope: AccessScope, changes: ProfileChanges, now: Date): Promise<void>;
}

export interface HouseholdWithNames {
  readonly household: Household;
  /** `userId` → `display_name` dos membros, inclusive ex-membros (só de casais do scope). */
  readonly displayNames: ReadonlyMap<string, string>;
  /**
   * `userId` → versão da foto (`updated_at`) dos membros cuja foto é visível a quem vê (RLS:
   * o próprio e membros ativos do mesmo casal). Ex-membros nunca aparecem aqui.
   */
  readonly avatarVersions: ReadonlyMap<string, Date>;
}

export interface HouseholdRepository {
  /** Casais ativos do usuário do scope, com membros (ativos e ex-membros) e nomes. */
  listForScope(scope: AccessScope): Promise<HouseholdWithNames[]>;
  findById(scope: AccessScope, householdId: string): Promise<Household | null>;
  findWithNames(scope: AccessScope, householdId: string): Promise<HouseholdWithNames | null>;
  /** Cria o casal e o criador como owner (política RLS: criador de casal vazio). */
  create(scope: AccessScope, household: Household): Promise<void>;
  /**
   * Persiste a saída de `userId` (left_at) e, se for o caso, o arquivamento do casal. Também
   * revoga convites pendentes criados por quem sai e apaga o layout dele desse casal.
   */
  saveLeave(scope: AccessScope, household: Household, userId: string): Promise<void>;
}

export interface CategoryRepository {
  /**
   * Insere as categorias padrão que faltarem no contexto (idempotente por `system_key`).
   * Retorna quantas foram criadas.
   */
  insertDefaults(
    scope: AccessScope,
    context: FinancialContext,
    defaults: readonly DefaultCategory[],
  ): Promise<number>;
  /** Todas as categorias do contexto (inclusive arquivadas), por nome. */
  listByContext(scope: AccessScope, context: FinancialContext): Promise<Category[]>;
  /** Categorias de todos os contextos do scope (pessoal + casais). */
  listForScope(scope: AccessScope): Promise<Category[]>;
  findById(scope: AccessScope, id: string): Promise<Category | null>;
  /** Lança `ConflictError` se já houver categoria ativa com o mesmo nome e tipo. */
  insert(scope: AccessScope, category: Category): Promise<void>;
  save(scope: AccessScope, category: Category): Promise<void>;
  delete(scope: AccessScope, id: string): Promise<boolean>;
  hasTransactions(scope: AccessScope, id: string): Promise<boolean>;
  /** Algum gasto recorrente (ativo ou cancelado) usa a categoria? (a FK impede apagar). */
  hasRecurring(scope: AccessScope, id: string): Promise<boolean>;
}

/** Filtro por banco: um banco ou `none` (só pessoais antigos sem banco). Casal nunca casa. */
export type BankFilter = Bank | 'none';

export interface TransactionFilter {
  /** Sem contexto = tudo que o scope vê (pessoal + casais). */
  readonly context?: FinancialContext;
  readonly from?: CivilDate;
  readonly to?: CivilDate;
  readonly categoryId?: string;
  readonly type?: TransactionType;
  readonly paymentMethod?: PaymentMethod;
  readonly bank?: BankFilter;
  /** Só casal: quem pagou. */
  readonly paidByUserId?: string;
  /** Busca por descrição (ILIKE + índice pg_trgm). */
  readonly search?: string;
  /** Só lançamentos parcelados (`installment_group_id` presente). */
  readonly installmentsOnly?: boolean;
  /** Só os gerados por este recorrente (`recurring_id`). */
  readonly recurringId?: string;
  readonly limit: number;
  /** Paginação keyset por (occurred_on desc, id desc). */
  readonly cursor?: { readonly occurredOn: CivilDate; readonly id: string };
}

/** Filtro das compras parceladas agregadas (uma linha por `installment_group_id`). */
export interface InstallmentPurchaseFilter {
  /** Sem contexto = tudo que o scope vê (pessoal + casais ativos). */
  readonly context?: FinancialContext;
  /** Período (inclusivo): só compras com alguma parcela nele. */
  readonly from?: CivilDate;
  readonly to?: CivilDate;
  /** Categoria / tipo / forma de pagamento / texto da parcela de referência (menor número existente). */
  readonly categoryId?: string;
  readonly type?: TransactionType;
  readonly paymentMethod?: PaymentMethod;
  readonly bank?: BankFilter;
  readonly search?: string;
}

/** Chave de ordenação de uma compra: data (do período ou da referência) desc, grupo desc. */
export interface InstallmentPurchaseKey {
  readonly groupId: string;
  readonly sortDate: CivilDate;
}

/** Busca agrupada: um resultado por compra parcelada (ou por lançamento avulso). */
export interface SearchHit {
  /** Lançamento que representa o resultado (parcela encontrada mais recente até hoje, ou a próxima). */
  readonly transaction: Transaction;
  /** Quantos lançamentos do resultado bateram com a busca (1 para avulso). */
  readonly matchedCount: number;
}

export interface TransactionRepository {
  insertMany(scope: AccessScope, transactions: readonly Transaction[]): Promise<void>;
  /**
   * Lançamentos gerados por recorrente: `ON CONFLICT (recurring_id, recurring_month) DO NOTHING`
   * (segunda barreira contra cobrança dupla). Devolve os ids realmente inseridos.
   */
  insertGenerated(scope: AccessScope, transactions: readonly Transaction[]): Promise<string[]>;
  findById(scope: AccessScope, id: string): Promise<Transaction | null>;
  update(scope: AccessScope, transaction: Transaction): Promise<void>;
  /** Apaga os ids visíveis ao scope; retorna os apagados. */
  deleteMany(scope: AccessScope, ids: readonly string[]): Promise<string[]>;
  /** Parcelas **visíveis ao scope** de um grupo a partir de `fromNumber` (inclusive), por número. */
  listInstallments(scope: AccessScope, groupId: string, fromNumber: number): Promise<Transaction[]>;
  list(scope: AccessScope, filter: TransactionFilter): Promise<Transaction[]>;
  count(scope: AccessScope, filter: Omit<TransactionFilter, 'limit' | 'cursor'>): Promise<number>;
  /** Todas as parcelas visíveis ao scope dos grupos pedidos (por grupo e número). */
  listByInstallmentGroups(scope: AccessScope, groupIds: readonly string[]): Promise<Transaction[]>;
  /** Compras que batem com o filtro, paginadas (keyset por `sortDate` desc, `groupId` desc). */
  listInstallmentPurchaseKeys(
    scope: AccessScope,
    filter: InstallmentPurchaseFilter & {
      readonly limit: number;
      readonly cursor?: InstallmentPurchaseKey;
    },
  ): Promise<InstallmentPurchaseKey[]>;
  /**
   * Agregado de **todas** as compras do filtro (sem paginação): quantas são e a soma das
   * parcelas com data depois de `today` das compras de **despesa** (tipo da referência).
   */
  installmentPurchaseTotals(
    scope: AccessScope,
    filter: InstallmentPurchaseFilter,
    today: CivilDate,
  ): Promise<{ readonly count: number; readonly remainingExpenseCents: number }>;
  /**
   * Busca por descrição agrupada (parcelas da mesma compra = 1 resultado), por data do
   * representante desc (`today` decide o representante), no máximo `limit`.
   */
  searchGrouped(
    scope: AccessScope,
    input: {
      readonly context: FinancialContext;
      readonly search: string;
      readonly today: CivilDate;
      readonly limit: number;
    },
  ): Promise<SearchHit[]>;
  /** Quantos resultados agrupados a busca tem. */
  countSearchGrouped(
    scope: AccessScope,
    input: { readonly context: FinancialContext; readonly search: string },
  ): Promise<number>;
}

export type RecurringStatusFilter = 'active' | 'canceled' | 'all';

export interface RecurringFilter {
  /** Sem contexto = tudo que o scope vê (pessoal + casais ativos). */
  readonly context?: FinancialContext;
  readonly status: RecurringStatusFilter;
}

export interface RecurringExpenseRepository {
  insert(scope: AccessScope, recurring: RecurringExpense): Promise<void>;
  findById(scope: AccessScope, id: string): Promise<RecurringExpense | null>;
  /** Como `findById`, travando a linha (`FOR UPDATE`) até o fim da transação. */
  lockById(scope: AccessScope, id: string): Promise<RecurringExpense | null>;
  /** Ativos primeiro (próxima cobrança asc), depois cancelados (cancelamento desc). */
  list(scope: AccessScope, filter: RecurringFilter): Promise<RecurringExpense[]>;
  save(scope: AccessScope, recurring: RecurringExpense): Promise<void>;
  /** Ids dos ativos **criados pelo usuário do scope** com cobrança vencida até `today`. */
  listDueIds(scope: AccessScope, today: CivilDate): Promise<string[]>;
  /** Cancela todos os ativos do casal (sair do casal). Devolve quantos. */
  cancelAllOfHousehold(scope: AccessScope, householdId: string, now: Date): Promise<number>;
}

/**
 * Foto de perfil (migração 0015). Escrita só do próprio usuário do scope; leitura de quem o scope
 * enxerga (o próprio ou membro ativo de um casal do scope) — além do RLS.
 */
export interface AvatarRepository {
  /** `null` se não existe **ou** não é visível ao scope (sem diferença). */
  find(scope: AccessScope, userId: string): Promise<Avatar | null>;
  /** Cria ou substitui a do usuário do scope. */
  save(scope: AccessScope, avatar: Avatar): Promise<Avatar>;
  /** `false` se não havia. */
  delete(scope: AccessScope): Promise<boolean>;
}

/** Ponto de partida do saldo transportado (ADR 0028): só do próprio usuário, no máximo um. */
export interface StartingBalanceRepository {
  find(scope: AccessScope): Promise<StartingBalance | null>;
  /** Cria ou substitui o do usuário do scope. */
  save(scope: AccessScope, startingBalance: StartingBalance): Promise<StartingBalance>;
  /** `false` se não havia. */
  delete(scope: AccessScope): Promise<boolean>;
}

export interface BudgetRepository {
  /** Cria ou substitui (categoria + mês); devolve o orçamento persistido (id estável). */
  upsert(scope: AccessScope, budget: Budget): Promise<Budget>;
  listByMonth(scope: AccessScope, context: FinancialContext, month: YearMonth): Promise<Budget[]>;
  findById(scope: AccessScope, id: string): Promise<Budget | null>;
  delete(scope: AccessScope, id: string): Promise<boolean>;
}

export interface SettlementRepository {
  insert(scope: AccessScope, settlement: Settlement): Promise<void>;
  listByHousehold(scope: AccessScope, householdId: string): Promise<Settlement[]>;
  findById(scope: AccessScope, householdId: string, id: string): Promise<Settlement | null>;
  delete(scope: AccessScope, householdId: string, id: string): Promise<boolean>;
}

export interface InviteRepository {
  insert(scope: AccessScope, invite: Invite): Promise<void>;
}

export interface StoredLayout {
  readonly layout: Record<string, unknown>;
  readonly updatedAt: Date;
}

export interface DashboardLayoutRepository {
  find(scope: AccessScope, context: FinancialContext): Promise<StoredLayout | null>;
  save(
    scope: AccessScope,
    context: FinancialContext,
    layout: Record<string, unknown>,
    now: Date,
  ): Promise<StoredLayout>;
}

export interface PersonalTokenRepository {
  insert(scope: AccessScope, token: PersonalToken): Promise<void>;
  listForUser(scope: AccessScope): Promise<PersonalToken[]>;
  /** Revoga um token do próprio usuário; `false` se não existe/não é dele. */
  revoke(scope: AccessScope, id: string, now: Date): Promise<boolean>;
}

export interface AccountRepository {
  /**
   * Exclusão de conta: apaga todos os dados pessoais (transações, orçamentos, categorias,
   * ponto de partida, foto de perfil, layouts, tokens, sessões, credenciais) e anonimiza a
   * linha de `users` (sem e-mail, nome "Ex-membro", `deleted_at`). A linha fica só para integridade do histórico do casal.
   */
  deletePersonalDataAndAnonymize(scope: AccessScope, now: Date): Promise<void>;
}

// ─── Consultas agregadas (dashboard) — calculadas no banco, sempre com scope ──────────────

export interface ContextTotals {
  readonly incomeCents: number;
  readonly expenseCents: number;
  /** Nº de receitas / despesas no período. */
  readonly incomeCount: number;
  readonly expenseCount: number;
}

/** Totais de um dia (e, no casal, de um pagador: `paidByUserId`; pessoal = `null`). */
export interface DailyTotalsRow {
  /** `YYYY-MM-DD`. */
  readonly date: string;
  readonly paidByUserId: string | null;
  readonly incomeCents: number;
  readonly expenseCents: number;
  readonly count: number;
}

export interface CategoryTotal {
  readonly categoryId: string;
  readonly totalCents: number;
  readonly count: number;
}

export interface BankTotal {
  /** `null` = despesas antigas sem banco. */
  readonly bank: Bank | null;
  readonly totalCents: number;
  readonly count: number;
}

export interface MonthTotals {
  readonly month: string;
  readonly incomeCents: number;
  readonly expenseCents: number;
}

/** Parte do usuário do scope nas despesas do casal (50/50; centavo ímpar com quem pagou). */
export interface HouseholdShareTotal {
  readonly householdId: string;
  readonly categoryId: string;
  readonly shareCents: number;
}

export interface BalanceTotals {
  /** Σ do valor pago por pagador. */
  readonly paidByPayer: ReadonlyMap<string, Money>;
  /** Σ `floor(valor/2)` por pagador (parte adiantada do outro). */
  readonly advancedByPayer: ReadonlyMap<string, Money>;
  readonly settlements: readonly SettlementEntry[];
}

export interface FutureHouseholdExpense {
  /** Grupo do parcelamento; `null` = lançamento avulso com data futura. */
  readonly installmentGroupId: string | null;
  /** Lançamento da próxima data (o próprio, se avulso). */
  readonly transactionId: string;
  readonly description: string;
  readonly paidByUserId: string;
  /** Quantos lançamentos futuros (parcelas) e a soma deles. */
  readonly count: number;
  readonly totalCents: number;
  readonly nextDate: CivilDate;
  readonly lastDate: CivilDate;
}

export interface MemberSpendingRow {
  readonly month: string;
  readonly categoryId: string;
  readonly paidByUserId: string;
  readonly totalCents: number;
  readonly count: number;
}

export interface DateRange {
  readonly first: CivilDate | null;
  readonly last: CivilDate | null;
}

export interface DashboardQueries {
  /**
   * Menor e maior `occurred_on` dos lançamentos do contexto (sem contexto = tudo que o scope
   * vê: pessoal + casais ativos).
   */
  dateRange(scope: AccessScope, context?: FinancialContext): Promise<DateRange>;
  totals(scope: AccessScope, context: FinancialContext, period: Period): Promise<ContextTotals>;
  spendingByCategory(
    scope: AccessScope,
    context: FinancialContext,
    period: Period,
  ): Promise<CategoryTotal[]>;
  /** Despesas do período por banco (`null` = sem banco). */
  spendingByBank(
    scope: AccessScope,
    context: FinancialContext,
    period: Period,
  ): Promise<BankTotal[]>;
  /** Totais por mês (`YYYY-MM`) dentro do período (só meses com lançamentos). */
  monthlyTotals(
    scope: AccessScope,
    context: FinancialContext,
    period: Period,
    categoryId?: string,
  ): Promise<MonthTotals[]>;
  topExpenses(
    scope: AccessScope,
    context: FinancialContext,
    period: Period,
    limit: number,
  ): Promise<Transaction[]>;
  /**
   * Totais por dia (e por `paid_by_user_id`) no período — só dias com lançamento, em ordem de
   * data. Pessoal: só do dono; casal: só despesas do casal.
   */
  dailyTotals(
    scope: AccessScope,
    context: FinancialContext,
    period: Period,
  ): Promise<DailyTotalsRow[]>;
  /** Soma das parcelas (despesas parceladas) com data **depois** de `after`, por mês, em ordem. */
  upcomingInstallmentsByMonth(
    scope: AccessScope,
    context: FinancialContext,
    after: CivilDate,
  ): Promise<{ readonly month: string; readonly totalCents: number }[]>;
  /** Próximas parcelas depois de `after`, por data (asc). */
  upcomingInstallments(
    scope: AccessScope,
    context: FinancialContext,
    after: CivilDate,
    limit: number,
  ): Promise<Transaction[]>;
  householdShares(
    scope: AccessScope,
    householdIds: readonly string[],
    period: Period,
  ): Promise<HouseholdShareTotal[]>;
  /** Nº de despesas do período geradas por recorrente (`recurring_id` presente). */
  recurringExpenseCount(
    scope: AccessScope,
    context: FinancialContext,
    period: Period,
  ): Promise<number>;
  /**
   * Totais para o saldo acumulado; `since` filtra por `created_at` (acerto vigente) e
   * `until` por `occurred_on` das despesas e `settled_on` dos acertos (só até hoje — ADR 0024,
   * acertos desde a revisão 2026-11-30).
   */
  balanceTotals(
    scope: AccessScope,
    householdId: string,
    since: Date | null,
    until: CivilDate,
  ): Promise<BalanceTotals>;
  /**
   * Despesas do casal com data **depois** de `after`, agrupadas por compra (parcelas do mesmo
   * grupo juntas; avulsas uma a uma), por data da próxima parcela.
   */
  futureHouseholdExpenses(
    scope: AccessScope,
    householdId: string,
    after: CivilDate,
  ): Promise<FutureHouseholdExpense[]>;
  spendingByMember(
    scope: AccessScope,
    householdId: string,
    period: Period,
    categoryId?: string,
  ): Promise<MemberSpendingRow[]>;
}

/** Abre uma transação com RLS para o scope e entrega os repositórios ligados a ela. */
export interface UnitOfWork {
  run<T>(scope: AccessScope, work: (repos: ScopedRepositories) => Promise<T>): Promise<T>;
  /**
   * Fluxo de convite (`withInviteScope`): só o convite do hash fica visível, junto com o casal
   * e os membros dele. `userId` presente = aceite (pode entrar no casal).
   */
  runInvite<T>(
    input: { tokenHash: string; userId?: string },
    work: (repos: InviteFlowRepositories) => Promise<T>,
  ): Promise<T>;
}

export interface ScopedRepositories {
  readonly users: UserRepository;
  readonly households: HouseholdRepository;
  readonly categories: CategoryRepository;
  readonly transactions: TransactionRepository;
  readonly recurring: RecurringExpenseRepository;
  readonly budgets: BudgetRepository;
  readonly startingBalance: StartingBalanceRepository;
  readonly avatars: AvatarRepository;
  readonly settlements: SettlementRepository;
  readonly invites: InviteRepository;
  readonly layouts: DashboardLayoutRepository;
  readonly tokens: PersonalTokenRepository;
  readonly account: AccountRepository;
  readonly queries: DashboardQueries;
}

export interface InvitePreviewNames {
  readonly householdName: string;
  readonly invitedByName: string;
}

export interface InviteFlowRepositories {
  findInvite(): Promise<Invite | null>;
  /** E-mail (minúsculo) de quem aceita; `null` se a conta não existe/foi excluída. */
  findUserEmail(userId: string): Promise<string | null>;
  previewNames(invite: Invite): Promise<InvitePreviewNames | null>;
  /** Casal do convite (membros visíveis a quem tem o link). */
  findHousehold(householdId: string): Promise<Household | null>;
  /** Marca como aceito só se ainda pendente (uso único); `false` se alguém usou antes. */
  markAccepted(invite: Invite): Promise<boolean>;
  /** Entra no casal; `joined_at` vem do relógio do banco (ordem de entrada = cor fixa). */
  join(householdId: string, userId: string): Promise<void>;
  /** Ex-membro volta (convite novo): reativa a mesma participação (cor/ordem originais). */
  rejoin(householdId: string, userId: string): Promise<void>;
}

/** Autenticação por token pessoal (antes de existir scope). */
export interface PersonalTokenLookup {
  findByPrefix(prefix: string): Promise<PersonalToken | null>;
  /** Atualiza `last_used_at` (no máximo 1×/min). */
  touch(token: PersonalToken, now: Date): Promise<void>;
}

/** Access token OAuth (opaco) encontrado pelo hash, com o que é preciso para validá-lo. */
export interface OAuthAccessTokenRecord {
  readonly id: string;
  readonly clientId: string;
  readonly userId: string | null;
  readonly scopes: readonly string[];
  readonly resources: readonly string[];
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
  /** Sessão de origem ainda existe e não expirou (`true` quando o token não tem sessão). */
  readonly sessionActive: boolean;
  readonly clientDisabled: boolean;
  /** Conta excluída (anonimizada). */
  readonly userDeleted: boolean;
}

/** Autenticação por access token OAuth no /mcp (antes de existir scope). */
export interface OAuthTokenLookup {
  findAccessToken(tokenHash: string): Promise<OAuthAccessTokenRecord | null>;
}

/** Conexão OAuth = consentimento de um usuário a um cliente (Configurações). */
export interface OAuthConnection {
  readonly id: string;
  readonly clientId: string;
  readonly clientName: string | null;
  readonly redirectUris: readonly string[];
  readonly scopes: readonly string[];
  readonly connectedAt: Date;
  readonly lastUsedAt: Date | null;
}

export interface OAuthConnectionRepository {
  /** Só as do próprio usuário. */
  listForUser(userId: string): Promise<OAuthConnection[]>;
  /**
   * Revoga na hora: apaga consentimento + tokens de acesso/refresh do par (usuário, cliente).
   * `false` se a conexão não existe ou é de outro usuário.
   */
  revoke(userId: string, connectionId: string): Promise<boolean>;
}

/** Tabelas limpas por `app.cleanup_expired()` (migração 0011, ADR 0023). */
export const CLEANUP_TABLES = [
  'sessions',
  'oauth_access_tokens',
  'oauth_refresh_tokens',
  'oauth_client_assertions',
  'verifications',
  'rate_limits',
  'oauth_clients',
] as const;
export type CleanupTable = (typeof CLEANUP_TABLES)[number];

/** Linhas apagadas por tabela (só contagens — nada de dado pessoal). */
export type CleanupCounts = Readonly<Record<CleanupTable, number>>;

/**
 * Limpeza de dados vencidos (sessões, tokens OAuth, verificações, rate limits, clientes DCR
 * abandonados). Tarefa de sistema: não recebe scope nem entrada do cliente e nunca toca em
 * dados financeiros (tabelas com RLS).
 */
export interface ExpiredDataPurger {
  purgeExpired(): Promise<CleanupCounts>;
}

/**
 * Usuários ativos (não excluídos) — só ids. Usado pela rotina diária dos recorrentes, que roda a
 * geração no scope de cada um (RLS valendo); tarefa de sistema, sem entrada do cliente.
 */
export interface ActiveUserDirectory {
  listActiveUserIds(): Promise<string[]>;
}
