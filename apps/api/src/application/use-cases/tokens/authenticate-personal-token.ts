import { parsePersonalToken, type TokenScope } from '../../../domain/personal-token.js';
import type { PersonalTokenLookup } from '../../ports/repositories.js';
import type { Clock, SecretGenerator } from '../../ports/system.js';

export interface TokenIdentity {
  readonly userId: string;
  readonly tokenId: string;
  readonly scopes: readonly TokenScope[];
}

/**
 * `Authorization: Bearer fin_pat_…` → usuário + escopos. Busca pelo prefixo, compara o hash em
 * tempo constante, recusa revogado/expirado. `null` = credencial inválida (401 genérico).
 */
export class AuthenticatePersonalToken {
  constructor(
    private readonly lookup: PersonalTokenLookup,
    private readonly clock: Clock,
    private readonly secrets: SecretGenerator,
  ) {}

  async execute(raw: string): Promise<TokenIdentity | null> {
    const parsed = parsePersonalToken(raw);
    if (!parsed) return null;
    const token = await this.lookup.findByPrefix(parsed.prefix);
    const hash = this.secrets.sha256Hex(parsed.secret);
    if (!token || !this.secrets.safeEqualHex(hash, token.props.tokenHash)) return null;
    const now = this.clock.now();
    if (!token.isActive(now)) return null;
    await this.lookup.touch(token, now);
    return { userId: token.props.userId, tokenId: token.props.id, scopes: token.props.scopes };
  }
}
