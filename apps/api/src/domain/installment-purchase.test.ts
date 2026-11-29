import { describe, expect, it } from 'vitest';
import { Category } from './category.js';
import { CivilDate } from './civil-date.js';
import { personalContext } from './context.js';
import { NotFoundError } from './errors.js';
import {
  installmentBaseDescription,
  installmentStatus,
  summarizeInstallmentPurchase,
} from './installment-purchase.js';
import { Transaction } from './transaction.js';

const SANDRO = 'u-sandro';
const today = CivilDate.parse('2026-11-24');
const shopping = Category.create({
  id: 'c-shop',
  context: personalContext(SANDRO),
  kind: 'expense',
  systemKey: 'shopping',
  name: 'Compras',
  aliases: [],
  colorIndex: 2,
});

function purchase(totalCents: number, count: number, first: string, groupId = 'g1') {
  let seq = 0;
  return Transaction.createInstallments(
    { kind: 'personal', ownerId: SANDRO },
    {
      type: 'expense',
      amountCents: totalCents,
      occurredOn: CivilDate.parse(first),
      description: 'TV',
      bank: 'nubank' as const,
      paymentMethod: 'credit',
      category: shopping,
      createdByUserId: SANDRO,
      count,
    },
    { groupId, next: () => `${groupId}-t${String(++seq)}` },
  );
}

describe('installmentBaseDescription', () => {
  it('tira o sufixo " (n/N)" e mantém o resto', () => {
    expect(installmentBaseDescription('Seguro do carro (3/10)')).toBe('Seguro do carro');
    expect(installmentBaseDescription('TV (1 / 12) ')).toBe('TV');
    expect(installmentBaseDescription('TV 55" (Black Friday)')).toBe('TV 55" (Black Friday)');
    expect(installmentBaseDescription('(2/3)')).toBe('(2/3)');
  });
});

describe('installmentStatus', () => {
  it('past / today / upcoming pelo dia civil', () => {
    expect(installmentStatus(CivilDate.parse('2026-11-23'), today)).toBe('past');
    expect(installmentStatus(today, today)).toBe('today');
    expect(installmentStatus(CivilDate.parse('2026-11-25'), today)).toBe('upcoming');
  });
});

describe('summarizeInstallmentPurchase', () => {
  it('total exato (resto na 1ª), já pago inclui hoje, restante, por número', () => {
    // 1.000,01 em 3x a partir de 24/10: 24/10 (past), 24/11 (today), 24/12 (upcoming).
    const parcels = purchase(100_001, 3, '2026-10-24');
    const r = summarizeInstallmentPurchase([...parcels].reverse(), today);
    expect(r.groupId).toBe('g1');
    expect(r.description).toBe('TV');
    expect(r.installmentTotal).toBe(3);
    expect(r.lines.map((l) => [l.number, l.transaction.amount.cents, l.status])).toEqual([
      [1, 33_335, 'past'],
      [2, 33_333, 'today'],
      [3, 33_333, 'upcoming'],
    ]);
    expect(r.total.cents).toBe(100_001);
    expect(r.paid.cents).toBe(66_668);
    expect(r.remaining.cents).toBe(33_333);
    expect(r.reference.id).toBe('g1-t1');
    expect(r.missingNumbers).toEqual([]);
  });

  it('parcela excluída: soma só as existentes; declarado continua N', () => {
    const [, ...rest] = purchase(90_000, 3, '2026-12-10');
    const r = summarizeInstallmentPurchase(rest, today);
    expect(r.installmentTotal).toBe(3);
    expect(r.lines.map((l) => l.number)).toEqual([2, 3]);
    expect(r.missingNumbers).toEqual([1]);
    expect(r.total.cents).toBe(60_000);
    expect(r.paid.cents).toBe(0);
    expect(r.reference.props.installment?.number).toBe(2);
  });

  it('sem parcelas, lançamento avulso ou grupos misturados → não encontrado', () => {
    expect(() => summarizeInstallmentPurchase([], today)).toThrow(NotFoundError);
    const single = Transaction.create(
      { kind: 'personal', ownerId: SANDRO },
      {
        id: 'avulso',
        type: 'expense',
        amountCents: 100,
        occurredOn: today,
        description: 'x',
        bank: 'nubank' as const,
        category: shopping,
        createdByUserId: SANDRO,
      },
    );
    expect(() => summarizeInstallmentPurchase([single], today)).toThrow(NotFoundError);
    const mixed = [
      ...purchase(200, 2, '2026-11-01', 'g1'),
      ...purchase(200, 2, '2026-11-01', 'g2'),
    ];
    expect(() => summarizeInstallmentPurchase(mixed, today)).toThrow(NotFoundError);
  });
});
