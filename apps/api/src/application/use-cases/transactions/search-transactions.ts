import type { FinancialContext } from '../../../domain/context.js';
import {
  nextInstallment,
  summarizeInstallmentPurchase,
  type InstallmentLine,
  type InstallmentPurchase,
} from '../../../domain/installment-purchase.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { todayIn } from '../../support.js';
import { withCategories, type TransactionView } from './transaction-view.js';

/** Resultado agrupado: lançamento avulso (`purchase: null`) ou compra parcelada inteira. */
export interface SearchResultView {
  readonly view: TransactionView;
  readonly purchase:
    | (InstallmentPurchase & {
        readonly matchedCount: number;
        readonly next: InstallmentLine | null;
      })
    | null;
}

export interface SearchGroup {
  /** Lançamentos encontrados (cada parcela conta). */
  readonly total: number;
  /** Lista por lançamento (contrato anterior). */
  readonly items: TransactionView[];
  /** Agrupados por compra (até `limit`). */
  readonly results: SearchResultView[];
  readonly resultTotal: number;
}

export interface SearchResult {
  readonly query: string;
  readonly total: number;
  readonly resultTotal: number;
  readonly personal: SearchGroup;
  readonly households: (SearchGroup & { householdId: string; householdName: string })[];
}

/**
 * Busca do cabeçalho: só **procura** lançamentos existentes visíveis ao usuário (pessoais dele
 * + casais dele), agrupados por contexto. Nunca cria nem interpreta frases. `results` junta as
 * parcelas da mesma compra num resultado (com total, nº de parcelas e próxima parcela).
 */
export class SearchTransactions {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: { query: string; limit: number },
  ): Promise<SearchResult> {
    const search = input.query.trim();
    const today = todayIn(this.clock);
    return await this.uow.run(scope, async (repos) => {
      const group = async (context: FinancialContext): Promise<SearchGroup> => {
        const filter = { context, search };
        // Sequencial: uma conexão por transação (pg não multiplexa consultas).
        const rows = await repos.transactions.list(scope, { ...filter, limit: input.limit });
        const total = await repos.transactions.count(scope, filter);
        const hits = await repos.transactions.searchGrouped(scope, {
          ...filter,
          today,
          limit: input.limit,
        });
        const resultTotal = await repos.transactions.countSearchGrouped(scope, filter);
        const groupIds = hits.flatMap((h) => {
          const g = h.transaction.props.installment?.groupId;
          return g ? [g] : [];
        });
        const parcels = await repos.transactions.listByInstallmentGroups(scope, groupIds);
        const views = await withCategories(repos, scope, [
          ...rows,
          ...hits.map((h) => h.transaction),
        ]);
        const results = hits.map((hit, i): SearchResultView => {
          const view = views[rows.length + i];
          if (!view) throw new Error('Resultado sem categoria');
          const g = hit.transaction.props.installment?.groupId;
          const list = g ? parcels.filter((t) => t.props.installment?.groupId === g) : [];
          if (!g || list.length === 0) return { view, purchase: null };
          const purchase = summarizeInstallmentPurchase(list, today);
          return {
            view,
            purchase: {
              ...purchase,
              matchedCount: hit.matchedCount,
              next: nextInstallment(purchase),
            },
          };
        });
        return { total, items: views.slice(0, rows.length), results, resultTotal };
      };

      const personal = await group({ kind: 'personal', ownerId: scope.userId });
      const households = [];
      for (const { household } of await repos.households.listForScope(scope)) {
        const g = await group({ kind: 'household', householdId: household.id });
        households.push({ ...g, householdId: household.id, householdName: household.name });
      }
      return {
        query: search,
        total: personal.total + households.reduce((s, g) => s + g.total, 0),
        resultTotal: personal.resultTotal + households.reduce((s, g) => s + g.resultTotal, 0),
        personal,
        households,
      };
    });
  }
}
