import { z } from 'zod';
import { displayNameSchema } from './auth.js';

const AVATAR_URL = /^\/api\/users\/[0-9a-f-]{36}\/avatar\?v=\d+$/i;

/**
 * URL da foto de perfil (`/api/users/<id>/avatar?v=<updatedAt em ms>`): `v` muda a cada troca e
 * quebra o cache do navegador. `null` = sem foto ou não visível (ex-membro aparece sem foto).
 */
export const avatarUrlSchema = z.string().regex(AVATAR_URL).nullable();

/** Tamanho máximo da foto já decodificada (100 KB — igual ao CHECK do banco). */
export const AVATAR_MAX_BYTES = 102_400;

/** Tipos aceitos (detectados no servidor pelos primeiros bytes; o tipo do cliente é ignorado). */
export const AVATAR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AvatarMimeType = (typeof AVATAR_MIME_TYPES)[number];

/**
 * `PUT /api/me/avatar` — a imagem (JPEG, PNG ou WebP, até 100 KB depois de decodificada) em
 * base64 puro, sem o prefixo `data:…;base64,`. Tipo (pelos bytes) e tamanho → 422 no servidor.
 */
export const setAvatarBodySchema = z.object({
  image: z.base64().min(1),
});
export type SetAvatarBody = z.infer<typeof setAvatarBodySchema>;

/** Resposta do `PUT /api/me/avatar`: a URL nova (versão nova). */
export const avatarResponseSchema = z.object({
  avatarUrl: z.string().regex(AVATAR_URL),
});
export type AvatarResponse = z.infer<typeof avatarResponseSchema>;

/** `GET /api/users/:id/avatar?v=` — `v` opcional (versão; quando bate, resposta imutável). */
export const avatarParamsSchema = z.object({ id: z.uuid() });
export const avatarQuerySchema = z.object({ v: z.string().max(20).optional() });

export const householdRoleSchema = z.enum(['owner', 'member']);
export type HouseholdRole = z.infer<typeof householdRoleSchema>;

export const householdMemberSchema = z.object({
  userId: z.uuid(),
  displayName: z.string(),
  role: householdRoleSchema,
  joinedAt: z.iso.datetime({ offset: true }),
  /** Ordem de entrada no casal (1 = primeiro). Define a cor fixa do membro (`member-a`/`member-b`). */
  joinOrder: z.number().int().min(1),
  /** `true` para quem está na sessão — o front escreve "Você" no lugar do nome. */
  isCurrentUser: z.boolean(),
  /** Ex-membro (saiu do casal): o front exibe "ex-membro"; ordem e cor são preservadas. */
  former: z.boolean(),
  leftAt: z.iso.datetime({ offset: true }).nullable(),
  /** Foto de perfil: só de membros ativos (ex-membro → `null`). */
  avatarUrl: avatarUrlSchema,
});
export type HouseholdMemberDto = z.infer<typeof householdMemberSchema>;

export const householdSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  role: householdRoleSchema,
  members: z.array(householdMemberSchema),
});
export type HouseholdSummaryDto = z.infer<typeof householdSummarySchema>;

/** `GET /api/me` — dados de quem está na sessão. */
export const meResponseSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  displayName: z.string(),
  /** Foto de perfil de quem está na sessão (`null` = sem foto). */
  avatarUrl: avatarUrlSchema,
  /** Quando a dica de primeiro uso do "Editar painel" foi dispensada (`null` = mostrar). */
  dashboardHintDismissedAt: z.iso.datetime({ offset: true }).nullable(),
  households: z.array(householdSummarySchema),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

/**
 * `PATCH /api/me` — pelo menos um campo. `dashboardHintDismissed: true` marca a dica do
 * "Editar painel" como vista (o servidor grava a hora; a data não vem do cliente).
 */
export const updateMeBodySchema = z
  .object({
    displayName: displayNameSchema.optional(),
    dashboardHintDismissed: z.literal(true).optional(),
  })
  .refine((v) => v.displayName !== undefined || v.dashboardHintDismissed !== undefined, {
    error: 'Informe ao menos um campo',
  });
export type UpdateMeBody = z.infer<typeof updateMeBodySchema>;

/** `DELETE /api/me` — confirmação forte: o e-mail da conta digitado. */
export const deleteAccountBodySchema = z.object({
  confirmEmail: z.string().trim().min(3).max(320),
});
export type DeleteAccountBody = z.infer<typeof deleteAccountBodySchema>;
