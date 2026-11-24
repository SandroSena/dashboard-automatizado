import { z } from 'zod';
import { displayNameSchema } from './auth.js';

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
  households: z.array(householdSummarySchema),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

/** `PATCH /api/me`. */
export const updateMeBodySchema = z.object({ displayName: displayNameSchema });
export type UpdateMeBody = z.infer<typeof updateMeBodySchema>;

/** `DELETE /api/me` — confirmação forte: o e-mail da conta digitado. */
export const deleteAccountBodySchema = z.object({
  confirmEmail: z.string().trim().min(3).max(320),
});
export type DeleteAccountBody = z.infer<typeof deleteAccountBodySchema>;
