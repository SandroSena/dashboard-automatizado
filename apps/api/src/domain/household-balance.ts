import { ValidationError } from './errors.js';
import { Money } from './money.js';

export interface SharedExpense {
  readonly paidByUserId: string;
  readonly amount: Money;
}

export interface SettlementEntry {
  readonly fromUserId: string;
  readonly toUserId: string;
  readonly amount: Money;
}

/**
 * Saldo de cada membro: positivo = tem a receber; negativo = deve.
 * net(m) = Σ pago por m − Σ parte devida por m + acertos pagos por m − acertos recebidos por m.
 */
export type MemberBalances = ReadonlyMap<string, Money>;

/**
 * Saldo **acumulado** do casal (ADR 0011). Cada despesa é dividida 50/50; quem não pagou deve
 * `floor(total/2)` e o centavo ímpar fica com quem pagou. Acertos abatem o saldo.
 */
export function computeMemberBalances(
  memberIds: readonly string[],
  expenses: Iterable<SharedExpense>,
  settlements: Iterable<SettlementEntry> = [],
): MemberBalances {
  if (memberIds.length !== 2) {
    throw new ValidationError('O saldo do casal exige exatamente dois membros');
  }
  const [a, b] = memberIds as [string, string];
  const net = new Map<string, Money>([
    [a, Money.ZERO],
    [b, Money.ZERO],
  ]);
  const bump = (userId: string, delta: Money): void => {
    const current = net.get(userId);
    if (!current) throw ValidationError.field('userId', 'Pessoa não é membro do casal');
    net.set(userId, current.add(delta));
  };

  for (const e of expenses) {
    const other = e.paidByUserId === a ? b : a;
    if (e.paidByUserId !== a && e.paidByUserId !== b) {
      throw ValidationError.field('paidByUserId', 'Quem pagou precisa ser membro do casal');
    }
    // O pagador adiantou a parte do outro: tem `otherShare` a receber.
    const { otherShare } = e.amount.splitHalf();
    bump(e.paidByUserId, otherShare);
    bump(other, otherShare.negate());
  }

  for (const s of settlements) {
    bump(s.fromUserId, s.amount);
    bump(s.toUserId, s.amount.negate());
  }
  return net;
}

export type BalanceView =
  | { readonly status: 'settled' }
  | {
      readonly status: 'owed';
      readonly debtorUserId: string;
      readonly creditorUserId: string;
      readonly amount: Money;
    };

/** Quem deve a quem. A copy ("Laura deve R$ X para você") é montada pelo front. */
export function summarizeBalance(balances: MemberBalances): BalanceView {
  const entries = [...balances.entries()];
  const creditor = entries.find(([, m]) => m.isPositive());
  const debtor = entries.find(([, m]) => m.isNegative());
  if (!creditor || !debtor) return { status: 'settled' };
  return {
    status: 'owed',
    creditorUserId: creditor[0],
    debtorUserId: debtor[0],
    amount: creditor[1],
  };
}

/** Totais agregados no banco para o saldo (uma linha por pagador / par de acerto). */
export interface BalanceAggregates {
  /** Por pagador: Σ `floor(amount/2)` das despesas que ele pagou (parte adiantada do outro). */
  readonly advancedByPayer: ReadonlyMap<string, Money>;
  /** Acertos somados por par `from → to`. */
  readonly settlements: Iterable<SettlementEntry>;
}

/**
 * Mesmo resultado de `computeMemberBalances`, a partir de somas feitas no banco (a soma de
 * `floor(x/2)` é feita linha a linha no SQL, então o centavo ímpar continua com quem pagou).
 */
export function computeMemberBalancesFromAggregates(
  memberIds: readonly string[],
  aggregates: BalanceAggregates,
): MemberBalances {
  if (memberIds.length !== 2) {
    throw new ValidationError('O saldo do casal exige exatamente dois membros');
  }
  const [a, b] = memberIds as [string, string];
  const net = new Map<string, Money>([
    [a, Money.ZERO],
    [b, Money.ZERO],
  ]);
  const bump = (userId: string, delta: Money): void => {
    const current = net.get(userId);
    if (!current) throw ValidationError.field('userId', 'Pessoa não é membro do casal');
    net.set(userId, current.add(delta));
  };
  for (const [payer, advanced] of aggregates.advancedByPayer) {
    bump(payer, advanced);
    bump(payer === a ? b : a, advanced.negate());
  }
  for (const s of aggregates.settlements) {
    bump(s.fromUserId, s.amount);
    bump(s.toUserId, s.amount.negate());
  }
  return net;
}
