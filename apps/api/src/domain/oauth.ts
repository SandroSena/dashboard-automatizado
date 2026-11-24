import type { TokenScope } from './personal-token.js';

/**
 * OAuth do conector do Claude (ADR 0021). Regras puras: escopos, prefixos dos tokens e
 * política de redirect URIs aceitas no registro dinâmico.
 */

/** Escopos OAuth do recurso `/mcp` (mesmos de `@repo/shared`). */
export const MCP_SCOPES = ['mcp:read', 'mcp:write'] as const;
export const OAUTH_SCOPES = [...MCP_SCOPES, 'offline_access'] as const;
export type OAuthScope = (typeof OAUTH_SCOPES)[number];

/** Prefixos dos tokens emitidos (reconhecíveis por scanners de segredo; nunca mudar). */
export const OAUTH_ACCESS_TOKEN_PREFIX = 'fin_oat_';
export const OAUTH_REFRESH_TOKEN_PREFIX = 'fin_ort_';

/** `mcp:read`/`mcp:write` → escopos internos `read`/`write` (os mesmos do token pessoal). */
export function toTokenScopes(oauthScopes: readonly string[]): TokenScope[] {
  const scopes: TokenScope[] = [];
  if (oauthScopes.includes('mcp:read')) scopes.push('read');
  if (oauthScopes.includes('mcp:write')) scopes.push('write');
  return scopes;
}

/** Callback fixo dos apps hospedados do Claude (claude.ai web, Desktop, celular). */
export const CLAUDE_CALLBACKS = [
  'https://claude.ai/api/mcp/auth_callback',
  'https://claude.com/api/mcp/auth_callback',
] as const;

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export type RedirectKind = 'claude' | 'loopback';

/**
 * Classifica uma redirect URI permitida: callback do Claude ou loopback `http://` (Claude Code e
 * apps locais, porta variável — RFC 8252). Qualquer outra → `null` (recusada no registro).
 */
export function classifyRedirectUri(uri: string): { host: string; kind: RedirectKind } | null {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return null;
  }
  if (url.username || url.password || url.hash) return null;
  if (
    (CLAUDE_CALLBACKS as readonly string[]).includes(`${url.origin}${url.pathname}`) &&
    !url.search
  ) {
    return { host: url.hostname, kind: 'claude' };
  }
  if (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname)) {
    // Com a porta: no loopback ela identifica o programa local (aviso da tela).
    return { host: url.host, kind: 'loopback' };
  }
  return null;
}

/** Hosts cujos documentos de metadados de cliente (CIMD) aceitamos: só os do Claude. */
export const CIMD_ALLOWED_HOSTS = ['claude.ai', 'claude.com'] as const;

/** `client_id` CIMD aceito: HTTPS, sem credenciais/porta/query/fragmento, host do Claude. */
export function isAllowedClientMetadataUrl(clientId: string): boolean {
  let url: URL;
  try {
    url = new URL(clientId);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    !url.port &&
    !url.search &&
    !url.hash &&
    url.pathname.length > 1 &&
    (CIMD_ALLOWED_HOSTS as readonly string[]).includes(url.hostname)
  );
}
