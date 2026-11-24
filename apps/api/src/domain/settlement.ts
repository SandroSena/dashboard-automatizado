import type { CivilDate } from './civil-date.js';
import { ForbiddenError, ValidationError } from './errors.js';
import type { Household } from './household.js';
import { Money } from './money.js';

export interface SettlementProps {
  readonly id: string;
  readonly householdId: string;
  /** Quem transferiu o dinheiro (abate a dívida de `from`). */
  readonly fromUserId: string;
  readonly toUserId: string;
  readonly amount: Money;
  readonly settledOn: CivilDate;
  readonly note: string | null;
  readonly createdByUserId: string;
}

/**
 * Acerto entre membros do casal (ADR 0011): transferência que abate o saldo acumulado.
 * **Não é gasto** — não entra em totais, gráficos nem "gastos por pessoa".
 */
export class Settlement {
  private constructor(readonly props: SettlementProps) {}

  static create(input: {
    id: string;
    household: Household;
    fromUserId: string;
    toUserId: string;
    amountCents: number;
    settledOn: CivilDate;
    note?: string | null;
    createdByUserId: string;
  }): Settlement {
    const { household } = input;
    if (!household.isMember(input.createdByUserId)) {
      throw new ForbiddenError('Só membros do casal registram acertos');
    }
    if (!household.isMember(input.fromUserId) || !household.isMember(input.toUserId)) {
      throw ValidationError.field('fromUserId', 'Acerto só entre membros do casal');
    }
    if (input.fromUserId === input.toUserId) {
      throw ValidationError.field('toUserId', 'Acerto precisa ser entre pessoas diferentes');
    }
    const note = input.note?.trim() ?? '';
    if (note.length > 200) throw ValidationError.field('note', 'Observação muito longa');
    return new Settlement({
      id: input.id,
      householdId: household.id,
      fromUserId: input.fromUserId,
      toUserId: input.toUserId,
      amount: Money.positive(input.amountCents),
      settledOn: input.settledOn,
      note: note.length > 0 ? note : null,
      createdByUserId: input.createdByUserId,
    });
  }

  static restore(props: SettlementProps): Settlement {
    return new Settlement(props);
  }

  get amount(): Money {
    return this.props.amount;
  }
}
