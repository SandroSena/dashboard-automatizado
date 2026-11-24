import { z } from 'zod';

export const tokenScopeSchema = z.enum(['read', 'write']);
export type TokenScope = z.infer<typeof tokenScopeSchema>;

/** Token pessoal (ADR 0005) para o MCP: `fin_pat_<prefixo8>_<segredo>`. */
export const createTokenBodySchema = z.object({
  name: z.string().trim().min(1).max(60),
  /** `read` é obrigatório; `write` permite lançar/alterar. */
  scopes: z
    .array(tokenScopeSchema)
    .min(1)
    .max(2)
    .refine((s) => s.includes('read'), 'Inclua o escopo read'),
  /** Validade em dias (1–365). Omitido = sem expiração (revogável a qualquer momento). */
  expiresInDays: z.number().int().min(1).max(365).optional(),
});
export type CreateTokenBody = z.infer<typeof createTokenBodySchema>;

export const personalTokenSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  /** Parte visível (`fin_pat_<prefixo>_…`). */
  prefix: z.string(),
  scopes: z.array(tokenScopeSchema),
  createdAt: z.iso.datetime({ offset: true }),
  lastUsedAt: z.iso.datetime({ offset: true }).nullable(),
  expiresAt: z.iso.datetime({ offset: true }).nullable(),
  revokedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type PersonalTokenDto = z.infer<typeof personalTokenSchema>;

/** O segredo completo aparece **só nesta resposta**. */
export const createTokenResponseSchema = personalTokenSchema.extend({ token: z.string() });

export const listTokensResponseSchema = z.object({ items: z.array(personalTokenSchema) });
