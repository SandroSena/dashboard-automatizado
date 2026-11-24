import { ConflictError, ForbiddenError, ValidationError } from './errors.js';

/** Convite do casal expira em 7 dias (skill auth-security). */
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type InviteStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export interface InviteProps {
  readonly id: string;
  readonly householdId: string;
  readonly invitedByUserId: string;
  /** E-mail opcional: se preenchido, só esse e-mail pode usar o convite. */
  readonly email: string | null;
  /** SHA-256 (hex) do token de 256 bits; o token em claro só existe no link. */
  readonly tokenHash: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly acceptedAt: Date | null;
  readonly acceptedByUserId: string | null;
  readonly revokedAt: Date | null;
}

export class Invite {
  private constructor(readonly props: InviteProps) {}

  static create(input: {
    id: string;
    householdId: string;
    invitedByUserId: string;
    tokenHash: string;
    email?: string | null;
    now: Date;
  }): Invite {
    if (!/^[0-9a-f]{64}$/.test(input.tokenHash)) {
      throw ValidationError.field('tokenHash', 'Hash do convite inválido');
    }
    return new Invite({
      id: input.id,
      householdId: input.householdId,
      invitedByUserId: input.invitedByUserId,
      email: input.email ? input.email.trim().toLowerCase() : null,
      tokenHash: input.tokenHash,
      createdAt: input.now,
      expiresAt: new Date(input.now.getTime() + INVITE_TTL_MS),
      acceptedAt: null,
      acceptedByUserId: null,
      revokedAt: null,
    });
  }

  static restore(props: InviteProps): Invite {
    return new Invite(props);
  }

  get id(): string {
    return this.props.id;
  }

  get householdId(): string {
    return this.props.householdId;
  }

  status(now: Date): InviteStatus {
    if (this.props.acceptedAt) return 'accepted';
    if (this.props.revokedAt) return 'revoked';
    if (now.getTime() >= this.props.expiresAt.getTime()) return 'expired';
    return 'pending';
  }

  /** Pode ser usado por `email` agora? (uso único, não expirado, não revogado, e-mail confere) */
  isUsableBy(email: string, now: Date): boolean {
    return (
      this.status(now) === 'pending' &&
      (this.props.email === null || this.props.email === email.trim().toLowerCase())
    );
  }

  accept(input: { userId: string; email: string; now: Date }): Invite {
    const status = this.status(input.now);
    if (status === 'accepted') throw new ConflictError('Este convite já foi usado');
    if (status === 'revoked') throw new ConflictError('Este convite foi cancelado');
    if (status === 'expired') throw new ConflictError('Este convite expirou');
    if (this.props.email !== null && this.props.email !== input.email.trim().toLowerCase()) {
      throw new ForbiddenError('Este convite é para outro e-mail');
    }
    return new Invite({ ...this.props, acceptedAt: input.now, acceptedByUserId: input.userId });
  }

  revoke(now: Date): Invite {
    if (this.status(now) !== 'pending') throw new ConflictError('Convite não está pendente');
    return new Invite({ ...this.props, revokedAt: now });
  }
}
