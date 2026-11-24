import { ConflictError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';

/** Código estável do 409 da regra "um casal ativo por pessoa". */
export const ALREADY_IN_HOUSEHOLD = 'already_in_household';

/**
 * Regra de produto (2026-11-24): no máximo **um** casal ativo por pessoa. Lança 409
 * `already_in_household` com o casal atual em `meta` (o banco garante com índice único).
 */
export async function assertNoOtherActiveHousehold(
  uow: UnitOfWork,
  scope: AccessScope,
  exceptHouseholdId?: string,
): Promise<void> {
  const others = scope.householdIds.filter((id) => id !== exceptHouseholdId);
  if (others.length === 0) return;
  const current = await uow.run(scope, ({ households }) => households.listForScope(scope));
  const active = current.find(({ household }) => others.includes(household.id));
  throw new ConflictError(
    'Você já participa de um casal. Saia dele antes de entrar em outro.',
    {
      reason: ALREADY_IN_HOUSEHOLD,
      household: active
        ? { id: active.household.id, name: active.household.name }
        : { id: others[0] ?? null, name: null },
    },
    ALREADY_IN_HOUSEHOLD,
  );
}
