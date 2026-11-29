import type { HouseholdMemberDto } from '@repo/shared';
import type { MemberOrder } from '@/components/ui/avatar';

/** Campos mínimos de um membro (o contrato repete-os em membros, saldo e gastos por pessoa). */
export interface MemberLike {
  userId: string;
  displayName: string;
  joinOrder: number;
  isCurrentUser: boolean;
  former: boolean;
}

/** Cor fixa pela ordem de entrada no casal: 1 → member-a, 2 → member-b. */
export const memberOrder = (m: Pick<MemberLike, 'joinOrder'> | undefined): MemberOrder =>
  m?.joinOrder === 2 ? 2 : 1;

/** "Você" · "Laura" · "Laura (ex-membro)" — do ponto de vista de quem vê. */
export function memberName(m: MemberLike | undefined): string {
  if (!m) return 'Ex-membro';
  if (m.isCurrentUser) return 'Você';
  return m.former ? `${m.displayName} (ex-membro)` : m.displayName;
}

/** "você pagou" · "Laura pagou" · "Laura (ex-membro) pagou". */
export function paidByText(m: MemberLike | undefined): string {
  if (!m) return 'ex-membro pagou';
  if (m.isCurrentUser) return 'você pagou';
  return `${memberName(m)} pagou`;
}

/** "Você paga" · "Laura paga" · "Laura (ex-membro) paga" (recorrentes do casal). */
export function paysText(m: MemberLike | undefined): string {
  if (!m) return 'Ex-membro paga';
  if (m.isCurrentUser) return 'Você paga';
  return `${memberName(m)} paga`;
}

/** Classe de fundo da cor do membro (literais para o Tailwind detectar). */
export const memberDotClass: Record<MemberOrder, string> = {
  1: 'bg-member-a',
  2: 'bg-member-b',
};

/** Membros na ordem de entrada (cor estável). */
export const byJoinOrder = <T extends Pick<MemberLike, 'joinOrder'>>(members: readonly T[]): T[] =>
  [...members].sort((a, b) => a.joinOrder - b.joinOrder);

export const findMember = <T extends MemberLike>(members: readonly T[], userId: string | null) =>
  userId ? members.find((m) => m.userId === userId) : undefined;

export type { HouseholdMemberDto };
