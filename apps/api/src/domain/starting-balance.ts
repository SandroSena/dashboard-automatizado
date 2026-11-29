import type { CivilDate } from './civil-date.js';
import { ValidationError } from './errors.js';
import { Money } from './money.js';

/** Teto do ponto de partida (|valor|): R$ 100 milhões (CHECK igual no banco, migração 0014). */
export const STARTING_BALANCE_MAX_ABS_CENTS = 10_000_000_000;

export interface StartingBalanceProps {
  readonly ownerId: string;
  /** O valor vale para o **fim** deste dia (lançamentos com data ≤ ele são ignorados). */
  readonly date: CivilDate;
  /** Com sinal: positivo = "tinha dinheiro"; negativo = "estava devendo"; zero vale. */
  readonly amount: Money;
  readonly updatedAt: Date;
}

/**
 * Ponto de partida do saldo transportado (ADR 0028): opcional, **só pessoal**, no máximo um por
 * usuário. O acumulado começa em `amount` no fim de `date` e conta só lançamentos pessoais com
 * data **depois** dela. Sem ponto de partida, começa em zero e conta todos.
 */
export class StartingBalance {
  private constructor(readonly props: StartingBalanceProps) {}

  /** Regras: data até hoje (São Paulo) — não existe "ponto de partida no futuro"; |valor| ≤ teto. */
  static create(input: {
    readonly ownerId: string;
    readonly date: CivilDate;
    readonly amountCents: number;
    readonly today: CivilDate;
    readonly now: Date;
  }): StartingBalance {
    if (input.date.isAfter(input.today)) {
      throw ValidationError.field('date', 'O ponto de partida não pode ser uma data futura');
    }
    const amount = Money.ofCents(input.amountCents);
    if (Math.abs(amount.cents) > STARTING_BALANCE_MAX_ABS_CENTS) {
      throw ValidationError.field('amountCents', 'Valor fora do limite (até R$ 100 milhões)');
    }
    return new StartingBalance({
      ownerId: input.ownerId,
      date: input.date,
      amount,
      updatedAt: input.now,
    });
  }

  static restore(props: StartingBalanceProps): StartingBalance {
    return new StartingBalance(props);
  }

  get date(): CivilDate {
    return this.props.date;
  }

  get amount(): Money {
    return this.props.amount;
  }
}
