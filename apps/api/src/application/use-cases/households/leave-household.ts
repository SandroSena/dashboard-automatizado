import { ConflictError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { requireHousehold, todayIn } from '../../support.js';
import { computeHouseholdBalance } from './household-balance.js';

/** Quantas compras com despesa futura vão no `meta` do 409 (a contagem total vai sempre). */
export const FUTURE_EXPENSES_LIST_LIMIT = 10;

/**
 * Sair do casal: arquiva a participação (nunca apaga). Só sem despesas do casal com data
 * futura (ADR 0024: 409 `household_has_future_expenses`, com as compras pendentes) e com o
 * saldo de quem sai **zerado** (senão 409 com o valor e a direção). Quem sai perde todo acesso
 * (RLS: só membros ativos); o histórico fica para quem ficou. Sem membros ativos, o casal é
 * arquivado. Excluir conta herda (exige sair antes).
 */
export class LeaveHousehold {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope, householdId: string): Promise<{ archived: boolean }> {
    return await this.uow.run(scope, async (repos) => {
      const household = await requireHousehold(repos, scope, householdId);
      const today = todayIn(this.clock);
      // Primeiro as despesas futuras: acertar o saldo não basta enquanto elas existirem.
      const future = await repos.queries.futureHouseholdExpenses(scope, householdId, today);
      if (future.length > 0) {
        throw new ConflictError(
          'Ainda há despesas do casal com data futura (ex.: parcelas). Para sair, espere as ' +
            'datas passarem ou exclua esses lançamentos.',
          {
            reason: 'future_expenses',
            purchaseCount: future.length,
            expenseCount: future.reduce((n, f) => n + f.count, 0),
            totalCents: future.reduce((n, f) => n + f.totalCents, 0),
            lastDate: future.map((f) => f.lastDate.toString()).reduce((a, b) => (a > b ? a : b)),
            purchases: future.slice(0, FUTURE_EXPENSES_LIST_LIMIT).map((f) => ({
              installmentGroupId: f.installmentGroupId,
              transactionId: f.transactionId,
              description: f.description,
              paidByUserId: f.paidByUserId,
              count: f.count,
              totalCents: f.totalCents,
              nextDate: f.nextDate.toString(),
              lastDate: f.lastDate.toString(),
            })),
          },
          'household_has_future_expenses',
        );
      }
      const { balance } = await computeHouseholdBalance(repos, scope, household, today);
      if (
        balance.status === 'owed' &&
        (balance.debtorUserId === scope.userId || balance.creditorUserId === scope.userId)
      ) {
        const youOwe = balance.debtorUserId === scope.userId;
        throw new ConflictError(
          'Registre o acerto antes de sair: o saldo do casal precisa estar zerado.',
          {
            reason: 'balance_pending',
            amountCents: balance.amount.cents,
            direction: youOwe ? 'you_owe' : 'owed_to_you',
            counterpartUserId: youOwe ? balance.creditorUserId : balance.debtorUserId,
          },
        );
      }
      const now = this.clock.now();
      // Recorrentes do casal param (ADR 0027): os lançamentos já gerados ficam no histórico.
      // Antes de sair, porque depois o RLS já não deixa alterar nada do casal.
      await repos.recurring.cancelAllOfHousehold(scope, householdId, now);
      const updated = household.leave(scope.userId, now);
      await repos.households.saveLeave(scope, updated, scope.userId);
      return { archived: updated.archivedAt !== null };
    });
  }
}
