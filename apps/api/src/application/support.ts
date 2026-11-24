import { CivilDate, YearMonth } from '../domain/civil-date.js';
import type { FinancialContext } from '../domain/context.js';
import { NotFoundError } from '../domain/errors.js';
import type { Household } from '../domain/household.js';
import { assertHouseholdInScope, type AccessScope } from './access-scope.js';
import type { ScopedRepositories } from './ports/repositories.js';
import type { Clock } from './ports/system.js';

/** Contexto pedido pelo cliente → contexto autorizado (casal fora do scope → 404). */
export interface ContextInput {
  readonly context: 'personal' | 'household';
  readonly householdId?: string | undefined;
}

export function resolveContext(scope: AccessScope, input: ContextInput): FinancialContext {
  if (input.context === 'personal') return { kind: 'personal', ownerId: scope.userId };
  if (!input.householdId) throw new NotFoundError('Casal');
  assertHouseholdInScope(scope, input.householdId);
  return { kind: 'household', householdId: input.householdId };
}

/** "Hoje" no fuso de São Paulo (ADR 0010). */
export function todayIn(clock: Clock): CivilDate {
  return CivilDate.fromInstant(clock.now());
}

export function resolveMonth(month: string | undefined, clock: Clock): YearMonth {
  return month ? YearMonth.parse(month) : todayIn(clock).yearMonth;
}

/** Casal ativo do scope do qual o usuário é membro ativo; senão 404. */
export async function requireHousehold(
  repos: ScopedRepositories,
  scope: AccessScope,
  householdId: string,
): Promise<Household> {
  assertHouseholdInScope(scope, householdId);
  const household = await repos.households.findById(scope, householdId);
  if (!household?.isMember(scope.userId)) throw new NotFoundError('Casal');
  return household;
}

/** Razão segura (0 quando o denominador é 0). */
export const ratio = (part: number, total: number): number => (total === 0 ? 0 : part / total);
