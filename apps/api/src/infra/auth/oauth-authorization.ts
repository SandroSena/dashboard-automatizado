/**
 * Cola entre o fluxo de autorização do provedor OAuth (Better Auth) e o front (ADR 0021,
 * docs/mcp-oauth-contract.md). O provedor manda o navegador para `loginPage`/`consentPage` com
 * a consulta **assinada**; guardamos essa consulta (10 min, hash do id em `verifications`) e o
 * front só lida com um id opaco. A decisão chama o endpoint de consentimento do provedor com a
 * sessão do usuário — quem emite código/tokens continua sendo o Better Auth.
 */
import { verifyOAuthQueryParams } from '@better-auth/oauth-provider';
import { OAUTH_SCOPE_LABELS, type OAuthRequestDto, type OAuthScope } from '@repo/shared';
import { and, eq, like, lt } from 'drizzle-orm';
import type { Clock, IdGenerator, SecretGenerator } from '../../application/ports/system.js';
import { classifyRedirectUri, OAUTH_SCOPES } from '../../domain/oauth.js';
import type { Database } from '../db/client.js';
import { oauthClients, users, verifications } from '../db/schema/index.js';
import type { Auth } from './better-auth.js';

const PENDING_PREFIX = 'oauth-request:';
const MAX_PENDING_SECONDS = 15 * 60;

export type DecisionResult =
  | { ok: true; redirectUrl: string }
  | { ok: false; code: 'oauth_request_not_found' | 'oauth_request_invalid' };

export type DescribeResult =
  | { ok: true; request: OAuthRequestDto }
  | { ok: false; code: 'oauth_request_not_found' | 'oauth_request_invalid' };

interface Pending {
  readonly rowId: string;
  readonly query: string;
  readonly expiresAt: Date;
}

const isScope = (s: string): s is OAuthScope => (OAUTH_SCOPES as readonly string[]).includes(s);

export class OAuthAuthorizationService {
  constructor(
    private readonly auth: Auth,
    private readonly db: Database,
    private readonly secret: string,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly secrets: SecretGenerator,
  ) {}

  private identifier(id: string): string {
    return `${PENDING_PREFIX}${this.secrets.sha256Hex(id)}`;
  }

  /** Consulta assinada válida → id opaco do pedido; inválida/expirada → `null`. */
  async savePending(rawQuery: string): Promise<string | null> {
    if (rawQuery.length === 0 || rawQuery.length > 4096) return null;
    if (!(await verifyOAuthQueryParams(rawQuery, this.secret))) return null;
    const now = this.clock.now();
    const exp = Number(new URLSearchParams(rawQuery).get('exp'));
    const expiresAt = new Date(
      Math.min(
        Number.isFinite(exp) && exp > 0 ? exp * 1000 : now.getTime(),
        now.getTime() + MAX_PENDING_SECONDS * 1000,
      ),
    );
    if (expiresAt.getTime() <= now.getTime()) return null;
    const id = this.secrets.randomToken();
    await this.db
      .delete(verifications)
      .where(
        and(like(verifications.identifier, `${PENDING_PREFIX}%`), lt(verifications.expiresAt, now)),
      );
    await this.db.insert(verifications).values({
      id: this.ids.next(),
      identifier: this.identifier(id),
      value: rawQuery,
      expiresAt,
    });
    return id;
  }

  private async findPending(id: string): Promise<Pending | null> {
    const [row] = await this.db
      .select()
      .from(verifications)
      .where(eq(verifications.identifier, this.identifier(id)));
    if (!row || row.expiresAt.getTime() <= this.clock.now().getTime()) return null;
    return { rowId: row.id, query: row.value, expiresAt: row.expiresAt };
  }

  /** Dados da tela de consentimento (cliente, para onde vai a resposta, escopos, conta). */
  async describe(id: string, userId: string): Promise<DescribeResult> {
    const pending = await this.findPending(id);
    if (!pending) return { ok: false, code: 'oauth_request_not_found' };
    const params = new URLSearchParams(pending.query);
    const clientId = params.get('client_id') ?? '';
    const redirect = classifyRedirectUri(params.get('redirect_uri') ?? '');
    const [client] = await this.db
      .select({ name: oauthClients.name, uri: oauthClients.uri, disabled: oauthClients.disabled })
      .from(oauthClients)
      .where(eq(oauthClients.clientId, clientId));
    const [user] = await this.db
      .select({ displayName: users.displayName, email: users.email })
      .from(users)
      .where(eq(users.id, userId));
    if (!client || client.disabled || !redirect || !user?.email) {
      return { ok: false, code: 'oauth_request_invalid' };
    }
    const requested = (params.get('scope') ?? '').split(' ').filter(isScope);
    const scopes: OAuthScope[] = requested.length > 0 ? requested : ['mcp:read', 'mcp:write'];
    return {
      ok: true,
      request: {
        id,
        client: {
          id: clientId,
          name: client.name,
          uri: client.uri?.startsWith('https://') ? client.uri : null,
        },
        redirect,
        scopes: OAUTH_SCOPES.filter((s) => scopes.includes(s)).map((scope) => ({
          scope,
          label: OAUTH_SCOPE_LABELS[scope],
          required: scope !== 'mcp:write',
        })),
        user: { displayName: user.displayName, email: user.email },
        expiresAt: pending.expiresAt.toISOString(),
      },
    };
  }

  /**
   * Aprova/nega pelo endpoint de consentimento do provedor, com a sessão do usuário
   * (`headers` com o cookie). Uso único: o pedido some em seguida.
   */
  async decide(
    id: string,
    input: { accept: boolean; allowWrite?: boolean | undefined },
    headers: Headers,
  ): Promise<DecisionResult> {
    const pending = await this.findPending(id);
    if (!pending) return { ok: false, code: 'oauth_request_not_found' };
    const requested = (new URLSearchParams(pending.query).get('scope') ?? '').split(' ');
    const granted = input.allowWrite === false ? requested.filter((s) => s !== 'mcp:write') : null;
    // Uso único: apaga antes de chamar o provedor (duas abas não aprovam duas vezes).
    const deleted = await this.db
      .delete(verifications)
      .where(eq(verifications.id, pending.rowId))
      .returning({ id: verifications.id });
    if (deleted.length === 0) return { ok: false, code: 'oauth_request_not_found' };
    try {
      const result = (await this.auth.api.oauth2Consent({
        body: {
          accept: input.accept,
          oauth_query: pending.query,
          ...(granted && granted.length > 0 ? { scope: granted.join(' ') } : {}),
        },
        headers,
      })) as { url?: unknown };
      if (typeof result.url !== 'string') return { ok: false, code: 'oauth_request_invalid' };
      return { ok: true, redirectUrl: result.url };
    } catch {
      return { ok: false, code: 'oauth_request_invalid' };
    }
  }
}
