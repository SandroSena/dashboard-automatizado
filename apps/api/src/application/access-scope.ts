import type { FinancialContext } from '../domain/context.js';
import { NotFoundError } from '../domain/errors.js';

/**
 * O que o usuário autenticado pode ver/alterar (ADR 0006). Derivado **só** da sessão ou do
 * token, num único ponto (hook HTTP / auth do MCP). Todo caso de uso recebe o scope como 1º
 * argumento; ids de dono/casal vindos do cliente nunca são fonte de autorização.
 */
export interface AccessScope {
  readonly userId: string;
  readonly householdIds: readonly string[];
}

export function isHouseholdInScope(scope: AccessScope, householdId: string): boolean {
  return scope.householdIds.includes(householdId);
}

/** Casal fora do scope → 404 (não revelar existência). */
export function assertHouseholdInScope(scope: AccessScope, householdId: string): void {
  if (!isHouseholdInScope(scope, householdId)) throw new NotFoundError('Casal');
}

export function isContextInScope(scope: AccessScope, context: FinancialContext): boolean {
  return context.kind === 'personal'
    ? context.ownerId === scope.userId
    : isHouseholdInScope(scope, context.householdId);
}
