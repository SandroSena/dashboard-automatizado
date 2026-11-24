import type { Category } from './category.js';
import type { YearMonth } from './civil-date.js';
import type { FinancialContext } from './context.js';
import { ValidationError } from './errors.js';
import { Money } from './money.js';

export interface BudgetProps {
  readonly id: string;
  readonly context: FinancialContext;
  readonly categoryId: string;
  readonly month: YearMonth;
  readonly amount: Money;
}

/** Limite de alerta do orçamento (skill dominio-financeiro): 80% e 100%. */
export const BUDGET_WARNING_RATIO = 0.8;

export type BudgetStatus = 'ok' | 'warning' | 'over';

export class Budget {
  private constructor(readonly props: BudgetProps) {}

  static create(input: {
    id: string;
    context: FinancialContext;
    category: Category;
    month: YearMonth;
    amountCents: number;
  }): Budget {
    if (input.category.kind !== 'expense') {
      throw ValidationError.field('categoryId', 'Orçamento só vale para categorias de despesa');
    }
    if (!input.category.belongsTo(input.context)) {
      throw ValidationError.field('categoryId', 'Categoria não pertence a este contexto');
    }
    return new Budget({
      id: input.id,
      context: input.context,
      categoryId: input.category.id,
      month: input.month,
      amount: Money.positive(input.amountCents),
    });
  }

  static restore(props: BudgetProps): Budget {
    return new Budget(props);
  }

  /** ok (< 80%) · warning (80–100%) · over (> 100%). */
  statusFor(spent: Money): BudgetStatus {
    const ratio = spent.cents / this.props.amount.cents;
    if (ratio > 1) return 'over';
    if (ratio >= BUDGET_WARNING_RATIO) return 'warning';
    return 'ok';
  }
}
