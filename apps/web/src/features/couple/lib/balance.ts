import type { HouseholdBalanceDto } from '@repo/shared';
import { memberName, type MemberLike } from '@/lib/members';

/** Partes da frase do acerto, para destacar o valor na tela. */
export interface BalanceSentence {
  kind: 'settled' | 'owed';
  /** "Laura deve" / "Você deve" (vazio quando quites). */
  before: string;
  /** Valor (centavos) — só quando há saldo. */
  amountCents?: number;
  /** "para você" / "para Sandro". */
  after: string;
  /** Frase inteira em texto (leitor de tela, testes, toasts). */
  text: string;
}

const lower = (name: string) => (name === 'Você' ? 'você' : name);

/**
 * "Laura deve R$ X para você" · "Você deve R$ X para Sandro" · "Vocês estão quites" — do
 * ponto de vista de quem vê (`viewerRole` e `isCurrentUser` vêm da API; o valor também).
 */
export function balanceSentence(
  balance: HouseholdBalanceDto,
  formatAmount: (cents: number) => string,
): BalanceSentence {
  if (balance.status === 'settled' || balance.amountCents === 0) {
    return { kind: 'settled', before: '', after: '', text: 'Vocês estão quites' };
  }
  const find = (id: string | null): MemberLike | undefined =>
    id ? balance.members.find((m) => m.userId === id) : undefined;
  const debtor = memberName(find(balance.debtorUserId));
  const creditor = lower(memberName(find(balance.creditorUserId)));
  const before = `${debtor} deve`;
  const after = `para ${creditor}`;
  return {
    kind: 'owed',
    before,
    amountCents: balance.amountCents,
    after,
    text: `${before} ${formatAmount(balance.amountCents)} ${after}`,
  };
}

/** Frase do 409 ao sair do casal: "Você deve R$ X para Laura" / "Laura deve R$ X para você". */
export function pendingSentence(
  direction: 'you_owe' | 'owed_to_you',
  amount: string,
  counterpart: string,
): string {
  return direction === 'you_owe'
    ? `Você deve ${amount} para ${counterpart}`
    : `${counterpart} deve ${amount} para você`;
}
