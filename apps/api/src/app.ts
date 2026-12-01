import type { ClientMetadataResourceFetch } from '@better-auth/oauth-provider';
import helmet from '@fastify/helmet';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Clock, IdGenerator, SecretGenerator } from './application/ports/system.js';
import { DeleteAccount } from './application/use-cases/account/delete-account.js';
import { GetAvatar } from './application/use-cases/account/get-avatar.js';
import { GetDashboardLayout } from './application/use-cases/account/get-dashboard-layout.js';
import { SaveDashboardLayout } from './application/use-cases/account/save-dashboard-layout.js';
import { RemoveAvatar } from './application/use-cases/account/remove-avatar.js';
import { SetAvatar } from './application/use-cases/account/set-avatar.js';
import { UpdateProfile } from './application/use-cases/account/update-profile.js';
import { DeleteBudget } from './application/use-cases/budgets/delete-budget.js';
import { ListBudgets } from './application/use-cases/budgets/list-budgets.js';
import { SetBudget } from './application/use-cases/budgets/set-budget.js';
import { ArchiveCategory } from './application/use-cases/categories/archive-category.js';
import { CreateCategory } from './application/use-cases/categories/create-category.js';
import { DeleteCategory } from './application/use-cases/categories/delete-category.js';
import { ListCategories } from './application/use-cases/categories/list-categories.js';
import { UnarchiveCategory } from './application/use-cases/categories/unarchive-category.js';
import { UpdateCategory } from './application/use-cases/categories/update-category.js';
import { GetBudgetVsActual } from './application/use-cases/dashboard/get-budget-vs-actual.js';
import { GetCashFlow } from './application/use-cases/dashboard/get-cash-flow.js';
import { GetConsolidatedPersonal } from './application/use-cases/dashboard/get-consolidated-personal.js';
import { GetMonthlyEvolution } from './application/use-cases/dashboard/get-monthly-evolution.js';
import { GetDailyBreakdown } from './application/use-cases/dashboard/get-daily-breakdown.js';
import { GetMonthlySummary } from './application/use-cases/dashboard/get-monthly-summary.js';
import { GetSpendingByBank } from './application/use-cases/dashboard/get-spending-by-bank.js';
import { GetSpendingByCategory } from './application/use-cases/dashboard/get-spending-by-category.js';
import { GetTopExpenses } from './application/use-cases/dashboard/get-top-expenses.js';
import { GetMonthRange } from './application/use-cases/dashboard/get-month-range.js';
import { GetBalanceStatus } from './application/use-cases/balance-status/get-balance-status.js';
import {
  DeleteStartingBalance,
  GetStartingBalance,
  SetStartingBalance,
} from './application/use-cases/balance-status/starting-balance.js';
import { GetRecurringForecastDetails } from './application/use-cases/dashboard/get-recurring-forecast-details.js';
import { GetRecurringForecast } from './application/use-cases/dashboard/get-recurring-forecast.js';
import { GetUpcomingInstallments } from './application/use-cases/dashboard/get-upcoming-installments.js';
import { GetMe } from './application/use-cases/get-me.js';
import { AcceptInvite } from './application/use-cases/households/accept-invite.js';
import { CreateHousehold } from './application/use-cases/households/create-household.js';
import { DeleteSettlement } from './application/use-cases/households/delete-settlement.js';
import { GetHouseholdBalance } from './application/use-cases/households/get-household-balance.js';
import { GetHouseholdSpendingByMember } from './application/use-cases/households/get-household-spending-by-member.js';
import { GetInvite } from './application/use-cases/households/get-invite.js';
import { InviteToHousehold } from './application/use-cases/households/invite-to-household.js';
import { LeaveHousehold } from './application/use-cases/households/leave-household.js';
import { ListHouseholdMembers } from './application/use-cases/households/list-household-members.js';
import { ListSettlements } from './application/use-cases/households/list-settlements.js';
import { RegisterSettlement } from './application/use-cases/households/register-settlement.js';
import { AuthenticateOAuthToken } from './application/use-cases/oauth/authenticate-oauth-token.js';
import { ListOAuthConnections } from './application/use-cases/oauth/list-oauth-connections.js';
import { RevokeOAuthConnection } from './application/use-cases/oauth/revoke-oauth-connection.js';
import { CancelRecurringExpense } from './application/use-cases/recurring/cancel-recurring-expense.js';
import { CreateRecurringExpense } from './application/use-cases/recurring/create-recurring-expense.js';
import { GetRecurringExpense } from './application/use-cases/recurring/get-recurring-expense.js';
import { ListRecurringExpenses } from './application/use-cases/recurring/list-recurring-expenses.js';
import { PreviewRecurringSchedule } from './application/use-cases/recurring/preview-recurring-schedule.js';
import { UpdateRecurringExpense } from './application/use-cases/recurring/update-recurring-expense.js';
import { SeedDefaultCategories } from './application/use-cases/seed-default-categories.js';
import { AuthenticatePersonalToken } from './application/use-cases/tokens/authenticate-personal-token.js';
import { CreatePersonalToken } from './application/use-cases/tokens/create-personal-token.js';
import { ListPersonalTokens } from './application/use-cases/tokens/list-personal-tokens.js';
import { RevokePersonalToken } from './application/use-cases/tokens/revoke-personal-token.js';
import { CreateTransaction } from './application/use-cases/transactions/create-transaction.js';
import { DeleteTransaction } from './application/use-cases/transactions/delete-transaction.js';
import { GetInstallmentPurchase } from './application/use-cases/transactions/get-installment-purchase.js';
import { GetTransaction } from './application/use-cases/transactions/get-transaction.js';
import { ListInstallmentPurchases } from './application/use-cases/transactions/list-installment-purchases.js';
import { ListTransactions } from './application/use-cases/transactions/list-transactions.js';
import { SearchTransactions } from './application/use-cases/transactions/search-transactions.js';
import { UpdateTransaction } from './application/use-cases/transactions/update-transaction.js';
import type { AppConfig } from './config/env.js';
import { createAuth, mcpResourceUrl, type Auth } from './infra/auth/better-auth.js';
import { OAuthAuthorizationService } from './infra/auth/oauth-authorization.js';
import type { Database } from './infra/db/client.js';
import { DbRateLimiter } from './infra/rate-limit/db-rate-limiter.js';
import {
  DrizzleTokenLookup,
  DrizzleUnitOfWork,
  resolveAccessScope,
} from './infra/repositories/drizzle-repositories.js';
import {
  DrizzleOAuthConnectionRepository,
  DrizzleOAuthTokenLookup,
} from './infra/repositories/oauth-repositories.js';
import { cryptoSecrets, systemClock, uuidV7 } from './infra/system.js';
import { authRoutes } from './interfaces/http/auth.routes.js';
import { categoryRoutes } from './interfaces/http/categories.routes.js';
import { dashboardRoutes } from './interfaces/http/dashboard.routes.js';
import { registerErrorHandler } from './interfaces/http/error-handler.js';
import { healthRoutes } from './interfaces/http/health.routes.js';
import { householdRoutes } from './interfaces/http/households.routes.js';
import { INVALID_TOKEN_RULE, invalidTokenKey, mcpRoutes } from './interfaces/http/mcp.routes.js';
import { meRoutes } from './interfaces/http/me.routes.js';
import { oauthRoutes } from './interfaces/http/oauth.routes.js';
import { registerOpenApi } from './interfaces/http/openapi.js';
import { recurringRoutes } from './interfaces/http/recurring.routes.js';
import { registerSecurity } from './interfaces/http/security.js';
import { transactionRoutes } from './interfaces/http/transactions.routes.js';
import { wellKnownRoutes } from './interfaces/http/well-known.routes.js';

export interface AppDeps {
  readonly config: AppConfig;
  readonly db: Database;
  readonly clock?: Clock;
  readonly ids?: IdGenerator;
  readonly secrets?: SecretGenerator;
  /** Transporte do CIMD (testes); padrão: o de Node com proteção SSRF. */
  readonly fetchClientMetadata?: ClientMetadataResourceFetch;
}

export interface App {
  readonly server: FastifyInstance;
  readonly auth: Auth;
}

/** Composição (injeção de dependências manual). */
export function buildApp(deps: AppDeps): App {
  const { config, db } = deps;
  const clock = deps.clock ?? systemClock;
  const ids = deps.ids ?? uuidV7;
  const secrets = deps.secrets ?? cryptoSecrets;

  const server = Fastify({
    logger: {
      level: config.logLevel,
      redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
    },
    trustProxy: config.trustProxy,
    bodyLimit: 256 * 1024,
  }).withTypeProvider<ZodTypeProvider>();

  server.setValidatorCompiler(validatorCompiler);
  server.setSerializerCompiler(serializerCompiler);
  // Mutações só em JSON (skill auth-security): sem parser de text/plain.
  server.removeContentTypeParser('text/plain');

  // Infra
  const uow = new DrizzleUnitOfWork(db, ids);
  const rateLimiter = new DbRateLimiter(db, clock, ids);
  const tokenLookup = new DrizzleTokenLookup(db);

  // Casos de uso
  const seedDefaultCategories = new SeedDefaultCategories(uow);
  const acceptInvite = new AcceptInvite(uow, clock, secrets);
  const auth = createAuth({
    config,
    db,
    ids,
    clock,
    rateLimiter,
    seedDefaultCategories,
    acceptInvite,
    ...(deps.fetchClientMetadata ? { fetchClientMetadata: deps.fetchClientMetadata } : {}),
    onError: (message, err) => {
      server.log.error({ err }, message);
    },
  });

  registerErrorHandler(server);
  void server.register(helmet, { global: true });
  registerOpenApi(server, { exposeJson: !config.isProduction });
  const authenticatePersonalToken = new AuthenticatePersonalToken(tokenLookup, clock, secrets);
  const resolveScope = (userId: string) => resolveAccessScope(db, userId);
  const mcpResource = mcpResourceUrl(config.auth.baseUrl);
  registerSecurity(server, {
    auth,
    baseUrl: config.auth.baseUrl,
    resolveScope,
    authenticateToken: authenticatePersonalToken,
    invalidTokenLimit: { limiter: rateLimiter, rule: INVALID_TOKEN_RULE, key: invalidTokenKey },
  });

  // Casos de uso compartilhados por rotas HTTP e tools MCP (mesmas regras, mesmo isolamento).
  const createTransaction = new CreateTransaction(uow, ids);
  const updateTransaction = new UpdateTransaction(uow);
  const deleteTransaction = new DeleteTransaction(uow);
  const listTransactions = new ListTransactions(uow);
  const getTransaction = new GetTransaction(uow);
  const searchTransactions = new SearchTransactions(uow, clock);
  const getInstallmentPurchase = new GetInstallmentPurchase(uow, clock);
  const listCategories = new ListCategories(uow);
  const getMonthlySummary = new GetMonthlySummary(uow, clock);
  const getDailyBreakdown = new GetDailyBreakdown(uow, clock);
  const getSpendingByCategory = new GetSpendingByCategory(uow, clock);
  const setBudget = new SetBudget(uow, ids);
  const getMe = new GetMe(uow);
  const getHouseholdBalance = new GetHouseholdBalance(uow, clock);
  const registerSettlement = new RegisterSettlement(uow, ids);
  const createRecurring = new CreateRecurringExpense(uow, ids, clock);
  const updateRecurring = new UpdateRecurringExpense(uow, ids, clock);
  const cancelRecurring = new CancelRecurringExpense(uow, clock);
  const listRecurring = new ListRecurringExpenses(uow, clock);
  const previewRecurring = new PreviewRecurringSchedule(uow, clock);
  const getRecurring = new GetRecurringExpense(uow);
  // Mesma instância na rota e na tool get_balance_status (ADR 0028).
  const getBalanceStatus = new GetBalanceStatus(uow, clock);
  // Ponto de partida: as mesmas instâncias nas rotas (Preferências) e nas tools MCP.
  const getStartingBalance = new GetStartingBalance(uow);
  const setStartingBalance = new SetStartingBalance(uow, clock);
  const deleteStartingBalance = new DeleteStartingBalance(uow);

  const api = { prefix: '/api' };
  void server.register(healthRoutes, api);
  void server.register(authRoutes(auth, config.auth.baseUrl), api);
  void server.register(
    meRoutes({
      getMe,
      updateProfile: new UpdateProfile(uow, clock),
      deleteAccount: new DeleteAccount(uow, clock),
      createToken: new CreatePersonalToken(uow, ids, clock, secrets),
      listTokens: new ListPersonalTokens(uow),
      revokeToken: new RevokePersonalToken(uow, clock),
      getStartingBalance,
      setStartingBalance,
      deleteStartingBalance,
      setAvatar: new SetAvatar(uow, clock),
      removeAvatar: new RemoveAvatar(uow),
      getAvatar: new GetAvatar(uow),
      rateLimiter,
    }),
    api,
  );
  void server.register(
    transactionRoutes({
      createTransaction,
      updateTransaction,
      deleteTransaction,
      listTransactions,
      getTransaction,
      searchTransactions,
      getInstallmentPurchase,
      listInstallmentPurchases: new ListInstallmentPurchases(uow, clock),
    }),
    api,
  );
  void server.register(
    recurringRoutes({
      createRecurring,
      updateRecurring,
      cancelRecurring,
      listRecurring,
      getRecurring,
      previewRecurring,
    }),
    api,
  );
  // Mesmas instâncias nas rotas HTTP e nas tools MCP (create/rename/delete_category).
  const createCategory = new CreateCategory(uow, ids);
  const updateCategory = new UpdateCategory(uow);
  const deleteCategory = new DeleteCategory(uow);
  void server.register(
    categoryRoutes({
      listCategories,
      createCategory,
      updateCategory,
      archiveCategory: new ArchiveCategory(uow, clock),
      unarchiveCategory: new UnarchiveCategory(uow),
      deleteCategory,
    }),
    api,
  );
  void server.register(
    dashboardRoutes({
      getMonthlySummary,
      getSpendingByCategory,
      getSpendingByBank: new GetSpendingByBank(uow, clock),
      getMonthlyEvolution: new GetMonthlyEvolution(uow, clock),
      getCashFlow: new GetCashFlow(uow, clock),
      getTopExpenses: new GetTopExpenses(uow, clock),
      getDailyBreakdown,
      getUpcomingInstallments: new GetUpcomingInstallments(uow, clock),
      getRecurringForecast: new GetRecurringForecast(uow, clock),
      getRecurringForecastDetails: new GetRecurringForecastDetails(uow, clock),
      getBalanceStatus,
      getMonthRange: new GetMonthRange(uow, clock),
      getBudgetVsActual: new GetBudgetVsActual(uow, clock),
      getConsolidatedPersonal: new GetConsolidatedPersonal(uow, clock),
      listBudgets: new ListBudgets(uow, clock),
      setBudget,
      deleteBudget: new DeleteBudget(uow),
      getDashboardLayout: new GetDashboardLayout(uow),
      saveDashboardLayout: new SaveDashboardLayout(uow, clock),
    }),
    api,
  );
  void server.register(
    householdRoutes({
      baseUrl: config.auth.baseUrl,
      rateLimiter,
      createHousehold: new CreateHousehold(uow, ids, clock),
      inviteToHousehold: new InviteToHousehold(uow, ids, clock, secrets),
      getInvite: new GetInvite(uow, clock, secrets),
      acceptInvite,
      listHouseholdMembers: new ListHouseholdMembers(uow),
      getHouseholdBalance,
      getHouseholdSpendingByMember: new GetHouseholdSpendingByMember(uow, clock),
      registerSettlement,
      listSettlements: new ListSettlements(uow),
      deleteSettlement: new DeleteSettlement(uow),
      leaveHousehold: new LeaveHousehold(uow, clock),
    }),
    api,
  );

  void server.register(
    oauthRoutes({
      baseUrl: config.auth.baseUrl,
      authorization: new OAuthAuthorizationService(
        auth,
        db,
        config.auth.secret,
        ids,
        clock,
        secrets,
      ),
      listConnections: new ListOAuthConnections(new DrizzleOAuthConnectionRepository(db)),
      revokeConnection: new RevokeOAuthConnection(new DrizzleOAuthConnectionRepository(db)),
      rateLimiter,
    }),
    api,
  );

  // Fora de /api (a Vercel reescreve /mcp e /.well-known/* para a mesma função — ADR 0020).
  void server.register(
    wellKnownRoutes({ auth, baseUrl: config.auth.baseUrl, resource: mcpResource }),
  );
  void server.register(
    mcpRoutes({
      baseUrl: config.auth.baseUrl,
      resource: mcpResource,
      rateLimiter,
      authenticatePersonalToken,
      // Tokens OAuth são emitidos pelo Better Auth com o relógio do sistema.
      authenticateOAuthToken: new AuthenticateOAuthToken(
        new DrizzleOAuthTokenLookup(db),
        systemClock,
        secrets,
        mcpResource,
      ),
      resolveScope,
      useCases: {
        getMe,
        listCategories,
        createCategory,
        updateCategory,
        deleteCategory,
        createTransaction,
        getTransaction,
        updateTransaction,
        deleteTransaction,
        listTransactions,
        searchTransactions,
        getInstallmentPurchase,
        getMonthlySummary,
        getSpendingByCategory,
        getDailyBreakdown,
        setBudget,
        getHouseholdBalance,
        registerSettlement,
        createRecurring,
        updateRecurring,
        cancelRecurring,
        listRecurring,
        getRecurring,
        getBalanceStatus,
        getStartingBalance,
        setStartingBalance,
        deleteStartingBalance,
      },
      clock,
    }),
  );

  return { server, auth };
}
