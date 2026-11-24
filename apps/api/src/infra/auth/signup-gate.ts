import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Clock } from '../../application/ports/system.js';
import { Invite } from '../../domain/invite.js';
import type { Database } from '../db/client.js';
import { householdInvites } from '../db/schema/index.js';
import { withInviteScope } from '../db/scope.js';

export const sha256Hex = (value: string): string =>
  createHash('sha256').update(value, 'utf8').digest('hex');

/**
 * Cadastro fechado (ADR 0004): permitido se o e-mail está na `SIGNUP_ALLOWLIST` **ou** se há
 * um convite de casal pendente (não expirado, não usado, e-mail confere quando definido).
 * O aceite do convite (entrar no casal) é o caso de uso AcceptInvite (parte 2).
 */
export class SignupGate {
  constructor(
    private readonly db: Database,
    private readonly allowlist: readonly string[],
    private readonly clock: Clock,
  ) {}

  async isAllowed(email: string, inviteToken: string | undefined): Promise<boolean> {
    const normalized = email.trim().toLowerCase();
    if (this.allowlist.includes(normalized)) return true;
    if (!inviteToken || inviteToken.length > 200) return false;
    const tokenHash = sha256Hex(inviteToken);
    const row = await withInviteScope(this.db, { tokenHash }, async (tx) => {
      const [found] = await tx
        .select()
        .from(householdInvites)
        .where(eq(householdInvites.tokenHash, tokenHash));
      return found;
    });
    if (!row) return false;
    return Invite.restore(row).isUsableBy(normalized, this.clock.now());
  }
}
