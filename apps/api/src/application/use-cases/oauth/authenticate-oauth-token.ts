import { OAUTH_ACCESS_TOKEN_PREFIX, toTokenScopes } from '../../../domain/oauth.js';
import type { TokenScope } from '../../../domain/personal-token.js';
import type { OAuthTokenLookup } from '../../ports/repositories.js';
import type { Clock, SecretGenerator } from '../../ports/system.js';

export interface OAuthTokenIdentity {
  readonly userId: string;
  readonly clientId: string;
  readonly tokenId: string;
  /** `read`/`write` (de `mcp:read`/`mcp:write`); vazio = token sem escopo do MCP. */
  readonly scopes: readonly TokenScope[];
  /** Segundos desde epoch. */
  readonly expiresAt: number;
}

const TOKEN_BODY = /^[A-Za-z0-9_-]{16,256}$/;

/**
 * `Authorization: Bearer fin_oat_…` (emitido pelo provedor OAuth para o recurso `/mcp`) →
 * usuário + escopos. Opaco e guardado só como SHA-256: revogação vale na hora. Recusa token
 * expirado/revogado, de outro recurso (audiência — RFC 8707), de cliente desativado, de conta
 * excluída ou cuja sessão de origem acabou. `null` = 401 genérico.
 */
export class AuthenticateOAuthToken {
  constructor(
    private readonly lookup: OAuthTokenLookup,
    private readonly clock: Clock,
    private readonly secrets: SecretGenerator,
    /** Identificador do recurso protegido (`<origem>/mcp`). */
    private readonly resource: string,
  ) {}

  async execute(raw: string): Promise<OAuthTokenIdentity | null> {
    if (!raw.startsWith(OAUTH_ACCESS_TOKEN_PREFIX)) return null;
    const body = raw.slice(OAUTH_ACCESS_TOKEN_PREFIX.length);
    if (!TOKEN_BODY.test(body)) return null;
    const token = await this.lookup.findAccessToken(this.secrets.sha256Hex(body));
    if (!token?.userId) return null;
    const now = this.clock.now().getTime();
    if (token.expiresAt.getTime() <= now || token.revokedAt) return null;
    if (token.clientDisabled || token.userDeleted || !token.sessionActive) return null;
    if (!token.resources.includes(this.resource)) return null;
    return {
      userId: token.userId,
      clientId: token.clientId,
      tokenId: token.id,
      scopes: toTokenScopes(token.scopes),
      expiresAt: Math.floor(token.expiresAt.getTime() / 1000),
    };
  }
}
