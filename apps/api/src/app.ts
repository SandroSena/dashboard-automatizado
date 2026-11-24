import helmet from '@fastify/helmet';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Clock, IdGenerator, SecretGenerator } from './application/ports/system.js';
import { DeleteAccount } from './application/use-cases/account/delete-account.js';
import { GetDashboardLayout } from './application/use-cases/account/get-dashboard-layout.js';
import { SaveDashboardLayout } from './application/use-cases/account/save-dashboard-layout.js';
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
import { GetMonthlySummary } from './application/use-cases/dashboard/get-monthly-summary.js';
import { GetSpendingByCategory } from './application/use-cases/dashboard/get-spending-by-category.js';
import { GetTopExpenses } from './application/use-cases/dashboard/get-top-expenses.js';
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
import { SeedDefaultCategories } from './application/use-cases/seed-default-categories.js';
import { AuthenticatePersonalToken } from './application/use-cases/tokens/authenticate-personal-token.js';
import { CreatePersonalToken } from './application/use-cases/tokens/create-personal-token.js';
import { ListPersonalTokens } from './application/use-cases/tokens/list-personal-tokens.js';
import { RevokePersonalToken } from './application/use-cases/tokens/revoke-personal-token.js';
import { CreateTransaction } from './application/use-cases/transactions/create-transaction.js';
import { DeleteTransaction } from './application/use-cases/transactions/delete-transaction.js';
import { GetTransaction } from './application/use-cases/transactions/get-transaction.js';
import { ListTransactions } from './application/use-cases/transactions/list-transactions.js';
import { SearchTransactions } from './application/use-cases/transactions/search-transactions.js';
import { UpdateTransaction } from './application/use-cases/transactions/update-transaction.js';
import type { AppConfig } from './config/env.js';
import { createAuth, type Auth } from './infra/auth/better-auth.js';
import type { Database } from './infra/db/client.js';
import { DbRateLimiter } from './infra/rate-limit/db-rate-limiter.js';
import {
  DrizzleTokenLookup,
  DrizzleUnitOfWork,
  resolveAccessScope,
} from './infra/repositories/drizzle-repositories.js';
import { cryptoSecrets, systemClock, uuidV7 } from './infra/system.js';
import { authRoutes } from './interfaces/http/auth.routes.js';
import { categoryRoutes } from './interfaces/http/categories.routes.js';
import { dashboardRoutes } from './interfaces/http/dashboard.routes.js';
import { registerErrorHandler } from './interfaces/http/error-handler.js';
import { healthRoutes } from './interfaces/http/health.routes.js';
import { householdRoutes } from './interfaces/http/households.routes.js';
import { meRoutes } from './interfaces/http/me.routes.js';
import { registerOpenApi } from './interfaces/http/openapi.js';
import { registerSecurity } from './interfaces/http/security.js';
import { transactionRoutes } from './interfaces/http/transactions.routes.js';

export interface AppDeps {
  readonly config: AppConfig;
  readonly db: Database;
  readonly clock?: Clock;
  readonly ids?: IdGenerator;
  readonly secrets?: SecretGenerator;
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
    onError: (message, err) => {
      server.log.error({ err }, message);
    },
  });

  registerErrorHandler(server);
  void server.register(helmet, { global: true });
  registerOpenApi(server, { exposeJson: !config.isProduction });
  registerSecurity(server, {
    auth,
    baseUrl: config.auth.baseUrl,
    resolveScope: (userId) => resolveAccessScope(db, userId),
    authenticateToken: new AuthenticatePersonalToken(tokenLookup, clock, secrets),
  });

  const api = { prefix: '/api' };
  void server.register(healthRoutes, api);
  void server.register(authRoutes(auth, config.auth.baseUrl), api);
  void server.register(
    meRoutes({
      getMe: new GetMe(uow),
      updateProfile: new UpdateProfile(uow),
      deleteAccount: new DeleteAccount(uow, clock),
      createToken: new CreatePersonalToken(uow, ids, clock, secrets),
      listTokens: new ListPersonalTokens(uow),
      revokeToken: new RevokePersonalToken(uow, clock),
      rateLimiter,
    }),
    api,
  );
  void server.register(
    transactionRoutes({
      createTransaction: new CreateTransaction(uow, ids),
      updateTransaction: new UpdateTransaction(uow),
      deleteTransaction: new DeleteTransaction(uow),
      listTransactions: new ListTransactions(uow),
      getTransaction: new GetTransaction(uow),
      searchTransactions: new SearchTransactions(uow),
    }),
    api,
  );
  void server.register(
    categoryRoutes({
      listCategories: new ListCategories(uow),
      createCategory: new CreateCategory(uow, ids),
      updateCategory: new UpdateCategory(uow),
      archiveCategory: new ArchiveCategory(uow, clock),
      unarchiveCategory: new UnarchiveCategory(uow),
      deleteCategory: new DeleteCategory(uow),
    }),
    api,
  );
  void server.register(
    dashboardRoutes({
      getMonthlySummary: new GetMonthlySummary(uow, clock),
      getSpendingByCategory: new GetSpendingByCategory(uow, clock),
      getMonthlyEvolution: new GetMonthlyEvolution(uow, clock),
      getCashFlow: new GetCashFlow(uow, clock),
      getTopExpenses: new GetTopExpenses(uow, clock),
      getBudgetVsActual: new GetBudgetVsActual(uow, clock),
      getConsolidatedPersonal: new GetConsolidatedPersonal(uow, clock),
      listBudgets: new ListBudgets(uow, clock),
      setBudget: new SetBudget(uow, ids),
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
      getHouseholdBalance: new GetHouseholdBalance(uow),
      getHouseholdSpendingByMember: new GetHouseholdSpendingByMember(uow, clock),
      registerSettlement: new RegisterSettlement(uow, ids),
      listSettlements: new ListSettlements(uow),
      deleteSettlement: new DeleteSettlement(uow),
      leaveHousehold: new LeaveHousehold(uow, clock),
    }),
    api,
  );

  return { server, auth };
}
