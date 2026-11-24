import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import { withCategories, type TransactionView } from './transaction-view.js';

export interface SearchGroup {
  readonly total: number;
  readonly items: TransactionView[];
}

export interface SearchResult {
  readonly query: string;
  readonly total: number;
  readonly personal: SearchGroup;
  readonly households: (SearchGroup & { householdId: string; householdName: string })[];
}

/**
 * Busca do cabeçalho: só **procura** lançamentos existentes visíveis ao usuário (pessoais dele
 * + casais dele), agrupados por contexto. Nunca cria nem interpreta frases.
 */
export class SearchTransactions {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(
    scope: AccessScope,
    input: { query: string; limit: number },
  ): Promise<SearchResult> {
    const search = input.query.trim();
    return await this.uow.run(scope, async (repos) => {
      const group = async (
        context: Parameters<typeof repos.transactions.count>[1]['context'],
      ): Promise<SearchGroup> => {
        const filter = { ...(context ? { context } : {}), search };
        const [rows, total] = await Promise.all([
          repos.transactions.list(scope, { ...filter, limit: input.limit }),
          repos.transactions.count(scope, filter),
        ]);
        return { total, items: await withCategories(repos, scope, rows) };
      };

      // Sequencial: uma conexão por transação (pg não multiplexa consultas).
      const personal = await group({ kind: 'personal', ownerId: scope.userId });
      const households = [];
      for (const { household } of await repos.households.listForScope(scope)) {
        const g = await group({ kind: 'household', householdId: household.id });
        households.push({ ...g, householdId: household.id, householdName: household.name });
      }
      return {
        query: search,
        total: personal.total + households.reduce((s, g) => s + g.total, 0),
        personal,
        households,
      };
    });
  }
}
