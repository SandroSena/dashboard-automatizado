import { describe, expect, it } from 'vitest';
import { ValidationError } from './errors.js';
import { Money } from './money.js';

describe('Money', () => {
  it('soma e subtrai em centavos inteiros', () => {
    const a = Money.ofCents(4500);
    const b = Money.ofCents(1050);
    expect(a.add(b).cents).toBe(5550);
    expect(b.subtract(a).cents).toBe(-3450);
    expect(Money.sum([a, b, Money.ZERO]).cents).toBe(5550);
  });

  it('rejeita float e valores fora do inteiro seguro', () => {
    expect(() => Money.ofCents(45.5)).toThrow(ValidationError);
    expect(() => Money.ofCents(Number.MAX_SAFE_INTEGER + 1)).toThrow(ValidationError);
  });

  it('positive exige > 0', () => {
    expect(() => Money.positive(0)).toThrow(ValidationError);
    expect(() => Money.positive(-1)).toThrow(ValidationError);
    expect(Money.positive(1).cents).toBe(1);
  });

  describe('splitHalf (50/50 do casal)', () => {
    it('valor par divide igualmente', () => {
      const { payerShare, otherShare } = Money.ofCents(40000).splitHalf();
      expect(payerShare.cents).toBe(20000);
      expect(otherShare.cents).toBe(20000);
    });

    it('centavo ímpar fica com quem pagou (R$ 10,01 → 5,01 / 5,00)', () => {
      const { payerShare, otherShare } = Money.ofCents(1001).splitHalf();
      expect(payerShare.cents).toBe(501);
      expect(otherShare.cents).toBe(500);
    });

    it('R$ 0,01 → pagador arca com tudo', () => {
      const { payerShare, otherShare } = Money.ofCents(1).splitHalf();
      expect(payerShare.cents).toBe(1);
      expect(otherShare.cents).toBe(0);
    });
  });

  describe('allocate (parcelamento)', () => {
    it('resto vai para a 1ª parcela', () => {
      const parts = Money.ofCents(100001)
        .allocate(10)
        .map((m) => m.cents);
      expect(parts[0]).toBe(10001);
      expect(parts.slice(1)).toEqual(Array<number>(9).fill(10000));
      expect(parts.reduce((s, c) => s + c, 0)).toBe(100001);
    });

    it('3 mil em 10x → 10 parcelas de 300', () => {
      expect(
        Money.ofCents(300000)
          .allocate(10)
          .map((m) => m.cents),
      ).toEqual(Array<number>(10).fill(30000));
    });

    it('não gera parcela de zero centavo', () => {
      expect(() => Money.ofCents(5).allocate(10)).toThrow(ValidationError);
    });
  });
});
