import { describe, expect, it } from 'vitest';
import {
  computeMemberBalances,
  computeMemberBalancesFromAggregates,
  summarizeBalance,
} from './household-balance.js';
import { Money } from './money.js';

const SANDRO = 'sandro';
const LAURA = 'laura';
const members = [SANDRO, LAURA] as const;
const brl = (cents: number): Money => Money.ofCents(cents);

describe('saldo do casal (ADR 0011)', () => {
  it('eu paguei 300, ela 100 → ela deve 100 para mim', () => {
    const balances = computeMemberBalances(members, [
      { paidByUserId: SANDRO, amount: brl(30000) },
      { paidByUserId: LAURA, amount: brl(10000) },
    ]);
    expect(balances.get(SANDRO)?.cents).toBe(10000);
    expect(balances.get(LAURA)?.cents).toBe(-10000);
    expect(summarizeBalance(balances)).toEqual({
      status: 'owed',
      creditorUserId: SANDRO,
      debtorUserId: LAURA,
      amount: brl(10000),
    });
  });

  it('centavo ímpar fica com quem pagou: R$ 10,01 → o outro deve 5,00', () => {
    const balances = computeMemberBalances(members, [{ paidByUserId: LAURA, amount: brl(1001) }]);
    expect(balances.get(LAURA)?.cents).toBe(500);
    expect(balances.get(SANDRO)?.cents).toBe(-500);
  });

  it('acerto abate o saldo e pode zerar ("Vocês estão quites")', () => {
    const expenses = [
      { paidByUserId: SANDRO, amount: brl(30000) },
      { paidByUserId: LAURA, amount: brl(10000) },
    ];
    const balances = computeMemberBalances(members, expenses, [
      { fromUserId: LAURA, toUserId: SANDRO, amount: brl(10000) },
    ]);
    expect(balances.get(SANDRO)?.cents).toBe(0);
    expect(balances.get(LAURA)?.cents).toBe(0);
    expect(summarizeBalance(balances)).toEqual({ status: 'settled' });
  });

  it('acerto parcial mantém o restante devido; saldo é acumulado entre meses', () => {
    const balances = computeMemberBalances(
      members,
      [
        { paidByUserId: SANDRO, amount: brl(20000) }, // outubro
        { paidByUserId: SANDRO, amount: brl(12001) }, // novembro, ímpar
      ],
      [{ fromUserId: LAURA, toUserId: SANDRO, amount: brl(5000) }],
    );
    // Laura deve 10000 + 6000 − 5000 = 11000.
    expect(balances.get(LAURA)?.cents).toBe(-11000);
    expect(balances.get(SANDRO)?.cents).toBe(11000);
  });

  it('soma dos saldos é sempre zero', () => {
    const balances = computeMemberBalances(
      members,
      [
        { paidByUserId: SANDRO, amount: brl(999) },
        { paidByUserId: LAURA, amount: brl(12345) },
        { paidByUserId: SANDRO, amount: brl(1) },
      ],
      [{ fromUserId: SANDRO, toUserId: LAURA, amount: brl(777) }],
    );
    expect(Money.sum(balances.values()).cents).toBe(0);
  });

  it('rejeita pagador que não é membro', () => {
    expect(() =>
      computeMemberBalances(members, [{ paidByUserId: 'intruso', amount: brl(100) }]),
    ).toThrow();
  });
});

describe('saldo a partir de agregados do banco', () => {
  it('equivale ao cálculo linha a linha (centavo ímpar com quem pagou)', () => {
    const expenses = [
      { paidByUserId: SANDRO, amount: brl(1001) },
      { paidByUserId: SANDRO, amount: brl(999) },
      { paidByUserId: LAURA, amount: brl(12345) },
    ];
    const settlements = [{ fromUserId: SANDRO, toUserId: LAURA, amount: brl(777) }];
    const advanced = new Map<string, Money>();
    for (const e of expenses) {
      const prev = advanced.get(e.paidByUserId) ?? Money.ZERO;
      advanced.set(e.paidByUserId, prev.add(e.amount.splitHalf().otherShare));
    }
    const fromAgg = computeMemberBalancesFromAggregates(members, {
      advancedByPayer: advanced,
      settlements,
    });
    const direct = computeMemberBalances(members, expenses, settlements);
    expect(fromAgg.get(SANDRO)?.cents).toBe(direct.get(SANDRO)?.cents);
    expect(fromAgg.get(LAURA)?.cents).toBe(direct.get(LAURA)?.cents);
  });
});
