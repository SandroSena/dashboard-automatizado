/** Conversões entidade/read model → DTO (`@repo/shared`). Entidades não vazam para HTTP. */
import type {
  CategoryDto,
  CategoryRefDto,
  HouseholdMemberDto,
  PersonalTokenDto,
  SettlementDto,
  TransactionDto,
} from '@repo/shared';
import type { MemberView } from '../../application/use-cases/households/member-view.js';
import type { TransactionCursor } from '../../application/use-cases/transactions/list-transactions.js';
import type { TransactionView } from '../../application/use-cases/transactions/transaction-view.js';
import type { Category } from '../../domain/category.js';
import type { Period } from '../../domain/civil-date.js';
import type { FinancialContext } from '../../domain/context.js';
import type { PersonalToken } from '../../domain/personal-token.js';
import type { Settlement } from '../../domain/settlement.js';

export const iso = (d: Date): string => d.toISOString();
export const isoOrNull = (d: Date | null | undefined): string | null =>
  d ? d.toISOString() : null;

export function contextDto(context: FinancialContext): {
  context: 'personal' | 'household';
  householdId: string | null;
} {
  return context.kind === 'personal'
    ? { context: 'personal', householdId: null }
    : { context: 'household', householdId: context.householdId };
}

export const periodDto = (p: Period): { from: string; to: string } => ({
  from: p.start.toString(),
  to: p.end.toString(),
});

export function categoryRefDto(c: Category): CategoryRefDto {
  return {
    id: c.id,
    name: c.name,
    kind: c.kind,
    systemKey: c.systemKey,
    colorIndex: c.props.colorIndex,
  };
}

export function categoryDto(c: Category): CategoryDto {
  return {
    ...categoryRefDto(c),
    ...contextDto(c.context),
    aliases: [...c.props.aliases],
    archived: c.isArchived,
    archivedAt: isoOrNull(c.props.archivedAt),
  };
}

export function transactionDto({ transaction, category }: TransactionView): TransactionDto {
  const p = transaction.props;
  return {
    id: p.id,
    ...contextDto(p.context),
    type: p.type,
    amountCents: p.amount.cents,
    occurredOn: p.occurredOn.toString(),
    description: p.description,
    paymentMethod: p.paymentMethod,
    category: categoryRefDto(category),
    paidByUserId: p.paidByUserId,
    createdByUserId: p.createdByUserId,
    installment: p.installment ? { ...p.installment } : null,
  };
}

export function memberDto(m: MemberView): HouseholdMemberDto {
  return {
    userId: m.userId,
    displayName: m.displayName,
    role: m.role,
    joinedAt: iso(m.joinedAt),
    joinOrder: m.joinOrder,
    isCurrentUser: m.isCurrentUser,
    former: m.former,
    leftAt: isoOrNull(m.leftAt),
  };
}

export function settlementDto(s: Settlement): SettlementDto {
  const p = s.props;
  return {
    id: p.id,
    householdId: p.householdId,
    fromUserId: p.fromUserId,
    toUserId: p.toUserId,
    amountCents: p.amount.cents,
    settledOn: p.settledOn.toString(),
    note: p.note,
    createdByUserId: p.createdByUserId,
  };
}

export function tokenDto(t: PersonalToken): PersonalTokenDto {
  const p = t.props;
  return {
    id: p.id,
    name: p.name,
    prefix: `fin_pat_${p.prefix}`,
    scopes: [...p.scopes],
    createdAt: iso(p.createdAt),
    lastUsedAt: isoOrNull(p.lastUsedAt),
    expiresAt: isoOrNull(p.expiresAt),
    revokedAt: isoOrNull(p.revokedAt),
  };
}

// Cursor opaco: base64url de "AAAA-MM-DD|uuid".
const CURSOR_RE = /^(\d{4}-\d{2}-\d{2})\|([0-9a-f-]{36})$/;

export function encodeCursor(c: TransactionCursor | null): string | null {
  return c ? Buffer.from(`${c.occurredOn}|${c.id}`, 'utf8').toString('base64url') : null;
}

export function decodeCursor(raw: string | undefined): TransactionCursor | undefined {
  if (!raw) return undefined;
  const m = CURSOR_RE.exec(Buffer.from(raw, 'base64url').toString('utf8'));
  if (!m?.[1] || !m[2]) return undefined;
  return { occurredOn: m[1], id: m[2] };
}
