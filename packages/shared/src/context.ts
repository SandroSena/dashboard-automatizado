import { z } from 'zod';

/** Contexto financeiro: pessoal (do usuário da sessão) ou um casal do qual ele é membro. */
export const contextKindSchema = z.enum(['personal', 'household']);
export type ContextKind = z.infer<typeof contextKindSchema>;

/**
 * Campos de contexto para querystring/corpo. `householdId` é obrigatório quando
 * `context = household` e proibido no pessoal. **Não é fonte de autorização**: a API confere
 * se o casal pertence ao scope da sessão (fora dele → 404).
 */
export const contextShape = {
  context: contextKindSchema.default('personal'),
  householdId: z.uuid().optional(),
};

/** `superRefine` comum: casal exige `householdId`; pessoal não aceita. */
export function refineContext(
  value: { context?: string; householdId?: string | undefined },
  ctx: z.RefinementCtx,
): void {
  if (value.context === 'household' && !value.householdId) {
    ctx.addIssue({
      code: 'custom',
      path: ['householdId'],
      message: 'Informe o casal (householdId)',
    });
  }
  if (value.context === 'personal' && value.householdId) {
    ctx.addIssue({
      code: 'custom',
      path: ['householdId'],
      message: 'householdId só vale para o contexto do casal',
    });
  }
}

export const contextQuerySchema = z.object(contextShape).superRefine(refineContext);
export type ContextQuery = z.infer<typeof contextQuerySchema>;

export const idParamSchema = z.object({ id: z.uuid() });

/** Período fechado de dias civis. */
export const periodSchema = z.object({ from: z.iso.date(), to: z.iso.date() });
export type PeriodDto = z.infer<typeof periodSchema>;

/**
 * Posição do mês em relação a hoje (São Paulo): `past` = fechado (mês inteiro); `current` = em
 * andamento (contado **até hoje**, `isPartialMonth`); `future` = conta **todos os lançamentos já
 * registrados** do mês (na prática, parcelas). No futuro, taxa de poupança e variação vs mês
 * anterior não têm significado de "resultado": o front esconde ou rotula.
 */
export const monthStatusSchema = z.enum(['past', 'current', 'future']);
export type MonthStatus = z.infer<typeof monthStatusSchema>;
