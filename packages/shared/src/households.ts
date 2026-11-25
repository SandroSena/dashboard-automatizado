import { z } from 'zod';
import { categoryRefSchema } from './categories.js';
import { monthStatusSchema, periodSchema } from './context.js';
import { householdMemberSchema, householdSummarySchema } from './me.js';
import { centsSchema, isoDateSchema, positiveCentsSchema, yearMonthSchema } from './primitives.js';

export const householdNameSchema = z.string().trim().min(1).max(60);

export const householdParamSchema = z.object({ householdId: z.uuid() });

export const createHouseholdBodySchema = z.object({ name: householdNameSchema });
export const householdResponseSchema = householdSummarySchema;

export const householdMembersResponseSchema = z.object({
  members: z.array(householdMemberSchema),
});

// ─── Convites ─────────────────────────────────────────────────────────────────────────────

export const createInviteBodySchema = z.object({
  /** Opcional: se informado, só esse e-mail aceita o convite. */
  email: z.email().optional(),
});

/** O token aparece **só nesta resposta** (guardamos o hash). */
export const createInviteResponseSchema = z.object({
  id: z.uuid(),
  token: z.string(),
  /** Link para copiar: `<origem>/convite#<token>` (fragmento não vai para logs de servidor). */
  url: z.url(),
  expiresAt: z.iso.datetime({ offset: true }),
});

/** Token do link de convite (corpo, nunca na URL da API). */
export const inviteTokenBodySchema = z.object({ token: z.string().min(16).max(200) });

export const invitePreviewSchema = z.object({
  status: z.enum(['pending', 'accepted', 'revoked', 'expired']),
  /** Só quando `pending`. */
  householdName: z.string().nullable(),
  invitedByName: z.string().nullable(),
  expiresAt: z.iso.datetime({ offset: true }),
  /** O convite é restrito a um e-mail (não revelamos qual). */
  emailRestricted: z.boolean(),
});
export type InvitePreviewDto = z.infer<typeof invitePreviewSchema>;

export const acceptInviteResponseSchema = z.object({ householdId: z.uuid() });

// ─── Saldo e acertos ──────────────────────────────────────────────────────────────────────

const memberRef = {
  userId: z.uuid(),
  displayName: z.string(),
  joinOrder: z.number().int().min(1),
  isCurrentUser: z.boolean(),
  former: z.boolean(),
};

/**
 * Saldo **acumulado** (ADR 0011). Dados estruturados; a frase ("Laura deve R$ X para você")
 * é montada no front do ponto de vista de quem vê (`viewerRole`).
 */
export const householdBalanceSchema = z.object({
  householdId: z.uuid(),
  status: z.enum(['settled', 'owed']),
  debtorUserId: z.uuid().nullable(),
  creditorUserId: z.uuid().nullable(),
  amountCents: centsSchema,
  viewerRole: z.enum(['debtor', 'creditor', 'none']),
  /** Início do acerto vigente (saída mais recente de um membro); `null` = desde o início. */
  since: z.iso.datetime({ offset: true }).nullable(),
  members: z.array(
    z.object({
      ...memberRef,
      paidCents: centsSchema,
      shareCents: centsSchema,
      settlementsPaidCents: centsSchema,
      settlementsReceivedCents: centsSchema,
      /** positivo = tem a receber; negativo = deve. */
      netCents: centsSchema,
    }),
  ),
});
export type HouseholdBalanceDto = z.infer<typeof householdBalanceSchema>;

export const settlementSchema = z.object({
  id: z.uuid(),
  householdId: z.uuid(),
  fromUserId: z.uuid(),
  toUserId: z.uuid(),
  amountCents: positiveCentsSchema,
  settledOn: isoDateSchema,
  note: z.string().nullable(),
  createdByUserId: z.uuid(),
});
export type SettlementDto = z.infer<typeof settlementSchema>;

export const createSettlementBodySchema = z.object({
  fromUserId: z.uuid(),
  toUserId: z.uuid(),
  amountCents: positiveCentsSchema,
  settledOn: isoDateSchema,
  note: z.string().trim().max(200).optional(),
});

export const listSettlementsResponseSchema = z.object({ items: z.array(settlementSchema) });

export const settlementParamSchema = z.object({
  householdId: z.uuid(),
  settlementId: z.uuid(),
});

// ─── Gastos por pessoa ───────────────────────────────────────────────────────────────────

export const spendingByMemberQuerySchema = z
  .object({
    /**
     * Mês inicial e final (`YYYY-MM`, inclusivos). Padrão: mês corrente. Máx. 24 meses. Meses
     * futuros contam o que já está lançado (parcelas); o mês corrente conta até hoje.
     */
    from: yearMonthSchema.optional(),
    to: yearMonthSchema.optional(),
    categoryId: z.uuid().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.from && v.to && v.from > v.to) {
      ctx.addIssue({ code: 'custom', path: ['from'], message: 'Início deve ser antes do fim' });
    }
  });

const memberAmount = z.object({ userId: z.uuid(), paidCents: centsSchema });

/** Só despesas do casal; acertos não são gastos (ADR 0011). */
export const spendingByMemberSchema = z.object({
  householdId: z.uuid(),
  from: yearMonthSchema,
  to: yearMonthSchema,
  period: periodSchema,
  totalCents: centsSchema,
  count: z.number().int(),
  members: z.array(
    z.object({
      ...memberRef,
      paidCents: centsSchema,
      /** Fração do total pago (0–1). */
      share: z.number(),
      count: z.number().int(),
    }),
  ),
  byCategory: z.array(
    z.object({
      category: categoryRefSchema,
      totalCents: centsSchema,
      members: z.array(memberAmount),
    }),
  ),
  byMonth: z.array(
    z.object({
      month: yearMonthSchema,
      monthStatus: monthStatusSchema,
      totalCents: centsSchema,
      members: z.array(memberAmount),
    }),
  ),
});
export type SpendingByMemberDto = z.infer<typeof spendingByMemberSchema>;

export const leaveHouseholdResponseSchema = z.object({
  householdId: z.uuid(),
  /** `true` quando ninguém ficou: o casal é arquivado. */
  archived: z.boolean(),
});
