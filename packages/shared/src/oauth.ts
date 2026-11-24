import { z } from 'zod';
import { tokenScopeSchema } from './tokens.js';

/**
 * OAuth do conector do Claude (ADR 0021, contrato em docs/mcp-oauth-contract.md).
 * O front só lida com o id opaco do pedido; PKCE/tokens ficam entre o Claude e a API.
 */

/** Escopos OAuth do recurso `/mcp`. */
export const OAUTH_SCOPES = ['mcp:read', 'mcp:write', 'offline_access'] as const;
export const oauthScopeSchema = z.enum(OAUTH_SCOPES);
export type OAuthScope = z.infer<typeof oauthScopeSchema>;

/** Textos pt-BR da tela de consentimento (fonte única: API e front). */
export const OAUTH_SCOPE_LABELS: Record<OAuthScope, string> = {
  'mcp:read': 'Ver seus lançamentos, categorias, orçamentos e resumos (pessoais e do casal)',
  'mcp:write': 'Lançar, alterar e excluir lançamentos, definir orçamentos e registrar acertos',
  offline_access: 'Continuar conectado sem pedir login de novo, até você desconectar',
};

/** Id opaco do pedido de autorização (`/autorizar?pedido=`). */
export const oauthRequestIdSchema = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);
export const oauthRequestParamSchema = z.object({ id: oauthRequestIdSchema });

/** `claude` = claude.ai (web, Desktop, celular); `loopback` = programa local (Claude Code). */
export const oauthRedirectKindSchema = z.enum(['claude', 'loopback']);

/** `GET /api/oauth/requests/:id` — dados da tela de consentimento. */
export const oauthRequestSchema = z.object({
  id: oauthRequestIdSchema,
  client: z.object({
    id: z.string(),
    /** Declarado pelo próprio cliente (registro dinâmico) — não prova identidade. */
    name: z.string().nullable(),
    uri: z.string().nullable(),
  }),
  /** `host` = host da redirect URI com a porta, se houver (`claude.ai`, `localhost:33418`). */
  redirect: z.object({ host: z.string(), kind: oauthRedirectKindSchema }),
  scopes: z.array(
    z.object({
      scope: oauthScopeSchema,
      label: z.string(),
      /** `false` só para `mcp:write` (checkbox "Permitir lançar e alterar"). */
      required: z.boolean(),
    }),
  ),
  user: z.object({ displayName: z.string(), email: z.string() }),
  expiresAt: z.iso.datetime({ offset: true }),
});
export type OAuthRequestDto = z.infer<typeof oauthRequestSchema>;

/** `POST /api/oauth/requests/:id/decision`. */
export const oauthDecisionBodySchema = z.object({
  accept: z.boolean(),
  /** Só com `accept: true`. `false` = conexão só de leitura. Padrão `true`. */
  allowWrite: z.boolean().optional(),
});
export type OAuthDecisionBody = z.infer<typeof oauthDecisionBodySchema>;

export const oauthDecisionResponseSchema = z.object({
  /** Navegar com `window.location.assign` (volta ao Claude com o código ou `access_denied`). */
  redirectUrl: z.url(),
});

/** Conexão OAuth ativa (Configurações → "Conexões do Claude"). */
export const oauthConnectionSchema = z.object({
  id: z.uuid(),
  clientName: z.string().nullable(),
  redirectHost: z.string(),
  kind: oauthRedirectKindSchema,
  /** `read` sempre; `write` quando pode lançar/alterar. */
  scopes: z.array(tokenScopeSchema),
  connectedAt: z.iso.datetime({ offset: true }),
  /** Último token emitido para a conexão (≈ última atividade). */
  lastUsedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type OAuthConnectionDto = z.infer<typeof oauthConnectionSchema>;

export const listOAuthConnectionsResponseSchema = z.object({
  items: z.array(oauthConnectionSchema),
});
