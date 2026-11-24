import { ValidationError } from './errors.js';

/**
 * Dinheiro em centavos inteiros (BRL, ADR 0010). Imutável; nunca usa float.
 * Pode ser negativo (saldos); valores de transação exigem `isPositive()`.
 */
export class Money {
  private constructor(readonly cents: number) {}

  static readonly ZERO = new Money(0);

  static ofCents(cents: number): Money {
    if (!Number.isSafeInteger(cents)) {
      throw ValidationError.field('amount', 'Valor deve ser um inteiro em centavos');
    }
    return cents === 0 ? Money.ZERO : new Money(cents);
  }

  /** Valor positivo obrigatório (ex.: transação, acerto, orçamento). */
  static positive(cents: number, field = 'amount'): Money {
    const m = Money.ofCents(cents);
    if (!m.isPositive()) throw ValidationError.field(field, 'Valor deve ser maior que zero');
    return m;
  }

  static sum(values: Iterable<Money>): Money {
    let total = 0;
    for (const v of values) total += v.cents;
    return Money.ofCents(total);
  }

  add(other: Money): Money {
    return Money.ofCents(this.cents + other.cents);
  }

  subtract(other: Money): Money {
    return Money.ofCents(this.cents - other.cents);
  }

  negate(): Money {
    return Money.ofCents(-this.cents);
  }

  abs(): Money {
    return this.cents < 0 ? this.negate() : this;
  }

  isZero(): boolean {
    return this.cents === 0;
  }

  isPositive(): boolean {
    return this.cents > 0;
  }

  isNegative(): boolean {
    return this.cents < 0;
  }

  equals(other: Money): boolean {
    return this.cents === other.cents;
  }

  compare(other: Money): -1 | 0 | 1 {
    return this.cents === other.cents ? 0 : this.cents < other.cents ? -1 : 1;
  }

  /**
   * Divisão 50/50 do casal (ADR 0011): quem não pagou deve `floor(total/2)`; quem pagou arca
   * com o restante (inclui o centavo ímpar). Ex.: 1001 → pagador 501, outro 500.
   */
  splitHalf(): { payerShare: Money; otherShare: Money } {
    if (this.isNegative())
      throw ValidationError.field('amount', 'Não é possível dividir valor negativo');
    const other = Math.floor(this.cents / 2);
    return { payerShare: Money.ofCents(this.cents - other), otherShare: Money.ofCents(other) };
  }

  /**
   * Divide em `parts` parcelas inteiras; o resto vai para a 1ª (parcelamento "10x").
   * Ex.: 100001 em 10 → [10001, 10000 × 9].
   */
  allocate(parts: number): Money[] {
    if (!Number.isInteger(parts) || parts < 1) {
      throw ValidationError.field('installments', 'Número de parcelas inválido');
    }
    if (!this.isPositive()) throw ValidationError.field('amount', 'Valor deve ser maior que zero');
    const base = Math.floor(this.cents / parts);
    if (base === 0) {
      throw ValidationError.field('installments', 'Cada parcela precisa ter ao menos R$ 0,01');
    }
    const remainder = this.cents - base * parts;
    return Array.from({ length: parts }, (_, i) =>
      Money.ofCents(i === 0 ? base + remainder : base),
    );
  }

  toJSON(): number {
    return this.cents;
  }
}
