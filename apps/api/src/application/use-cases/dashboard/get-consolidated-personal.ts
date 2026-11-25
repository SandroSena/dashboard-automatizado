import type { Category } from '../../../domain/category.js';
import { monthPace, type MonthPace } from '../../../domain/month-pace.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';
import { ratio, resolveMonth, todayIn } from '../../support.js';
import { monthWindow, type MonthWindow } from './month-window.js';

export interface ConsolidatedItem {
  readonly key: string;
  readonly systemKey: string | null;
  readonly name: string;
  readonly colorIndex: number | null;
  readonly customColor: string | null;
  readonly origin: 'shared_key' | 'personal' | 'household';
  readonly personalCents: number;
  readonly householdShareCents: number;
  readonly totalCents: number;
  readonly share: number;
}

export interface ConsolidatedPersonal extends MonthWindow {
  readonly incomeCents: number;
  readonly personalExpenseCents: number;
  readonly householdShareCents: number;
  readonly totalExpenseCents: number;
  readonly balanceCents: number;
  readonly households: { householdId: string; householdName: string; shareCents: number }[];
  readonly items: ConsolidatedItem[];
  /**
   * Régua do mês com a parte do casal (P4): mesma regra do resumo pessoal (`monthPace`), com
   * gasto = pessoais + a parte dele do casal e receita = receitas pessoais.
   */
  readonly pace: MonthPace;
}

/**
 * Visão consolidada **só do dono** (ADR 0012): gastos pessoais + a parte dele (50%, centavo
 * ímpar com quem pagou) das despesas dos casais, agrupados por `system_key`. Categorias sem
 * chave aparecem separadas com a origem. Nada pessoal de outra pessoa entra aqui.
 */
export class GetConsolidatedPersonal {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(
    scope: AccessScope,
    input: { month?: string | undefined },
  ): Promise<ConsolidatedPersonal> {
    const today = todayIn(this.clock);
    const window = monthWindow(resolveMonth(input.month, this.clock), today);
    const personal = { kind: 'personal' as const, ownerId: scope.userId };

    return await this.uow.run(scope, async ({ queries, categories, households }) => {
      const totals = await queries.totals(scope, personal, window.period);
      const personalRows = await queries.spendingByCategory(scope, personal, window.period);
      const myHouseholds = await households.listForScope(scope);
      const shares = await queries.householdShares(
        scope,
        myHouseholds.map((h) => h.household.id),
        window.period,
      );
      const catById = new Map((await categories.listForScope(scope)).map((c) => [c.id, c]));

      const groups = new Map<string, ConsolidatedItem & { personalName: boolean }>();
      const add = (category: Category, personalCents: number, shareCents: number): void => {
        const key = category.systemKey ?? `category:${category.id}`;
        const isPersonal = category.context.kind === 'personal';
        const prev = groups.get(key);
        if (!prev) {
          groups.set(key, {
            key,
            systemKey: category.systemKey,
            name: category.name,
            ...category.color,
            origin: category.systemKey ? 'shared_key' : isPersonal ? 'personal' : 'household',
            personalCents,
            householdShareCents: shareCents,
            totalCents: personalCents + shareCents,
            share: 0,
            personalName: isPersonal,
          });
          return;
        }
        // O nome/cor da categoria pessoal do usuário prevalece (é como ele a chama).
        const useThis = isPersonal && !prev.personalName;
        groups.set(key, {
          ...prev,
          ...(useThis ? { name: category.name, ...category.color, personalName: true } : {}),
          personalCents: prev.personalCents + personalCents,
          householdShareCents: prev.householdShareCents + shareCents,
          totalCents: prev.totalCents + personalCents + shareCents,
        });
      };

      for (const r of personalRows) {
        const c = catById.get(r.categoryId);
        if (c) add(c, r.totalCents, 0);
      }
      const shareByHousehold = new Map<string, number>();
      for (const s of shares) {
        const c = catById.get(s.categoryId);
        if (c) add(c, 0, s.shareCents);
        shareByHousehold.set(
          s.householdId,
          (shareByHousehold.get(s.householdId) ?? 0) + s.shareCents,
        );
      }

      const personalExpenseCents = totals.expenseCents;
      const householdShareCents = shares.reduce((s, r) => s + r.shareCents, 0);
      const totalExpenseCents = personalExpenseCents + householdShareCents;
      const items = [...groups.values()]
        .map(({ personalName: _ignored, ...item }) => ({
          ...item,
          share: ratio(item.totalCents, totalExpenseCents),
        }))
        .sort((a, b) => b.totalCents - a.totalCents);

      return {
        ...window,
        incomeCents: totals.incomeCents,
        personalExpenseCents,
        householdShareCents,
        totalExpenseCents,
        balanceCents: totals.incomeCents - totalExpenseCents,
        households: myHouseholds.map(({ household }) => ({
          householdId: household.id,
          householdName: household.name,
          shareCents: shareByHousehold.get(household.id) ?? 0,
        })),
        items,
        pace: monthPace({
          month: window.month,
          today,
          incomeCents: totals.incomeCents,
          expenseCents: totalExpenseCents,
        }),
      };
    });
  }
}
