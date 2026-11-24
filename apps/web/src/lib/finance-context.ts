import type { MeResponse } from '@repo/shared';

/**
 * Contexto financeiro de uma tela: pessoal (do usuário da sessão) ou o casal do qual ele é
 * membro. O `householdId` vem do `/api/me` — a API confere de novo (fora do scope → 404).
 */
export type FinanceContext = { kind: 'personal' } | { kind: 'household'; householdId: string };

export const PERSONAL_CONTEXT: FinanceContext = { kind: 'personal' };

/** Parâmetros de query (`context`, `householdId`) do contrato. */
export function contextParams(ctx: FinanceContext): Record<string, string> {
  return ctx.kind === 'household'
    ? { context: 'household', householdId: ctx.householdId }
    : { context: 'personal' };
}

/** Campos de corpo (`context`, `householdId`) do contrato. */
export function contextBody(
  ctx: FinanceContext,
): { context: 'personal' } | { context: 'household'; householdId: string } {
  return ctx.kind === 'household'
    ? { context: 'household', householdId: ctx.householdId }
    : { context: 'personal' };
}

/** Chave estável para query keys: "personal" | "household:<id>". */
export const contextKey = (ctx: FinanceContext): string =>
  ctx.kind === 'household' ? `household:${ctx.householdId}` : 'personal';

/** Casal ativo de quem está na sessão (no v1, no máximo um). */
export const activeHousehold = (me: MeResponse) => me.households[0];

/** Contexto a partir do escopo da URL; "casal" sem casal cai no pessoal. */
export function contextFor(me: MeResponse, scope: 'personal' | 'couple'): FinanceContext {
  const household = activeHousehold(me);
  return scope === 'couple' && household
    ? { kind: 'household', householdId: household.id }
    : PERSONAL_CONTEXT;
}

/** `URLSearchParams` sem valores ausentes. */
export function toSearch(params: Record<string, string | number | boolean | undefined>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') sp.set(key, String(value));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}
