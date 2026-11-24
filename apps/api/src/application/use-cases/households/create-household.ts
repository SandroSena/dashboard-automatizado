import { defaultCategoriesFor } from '../../../domain/default-categories.js';
import { NotFoundError } from '../../../domain/errors.js';
import { Household } from '../../../domain/household.js';
import type { AccessScope } from '../../access-scope.js';
import type { HouseholdWithNames, UnitOfWork } from '../../ports/repositories.js';
import type { Clock, IdGenerator } from '../../ports/system.js';
import { assertNoOtherActiveHousehold } from './one-household.js';

/** Cria o casal (quem cria vira owner) e as categorias de despesa padrão do casal. */
export class CreateHousehold {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope, input: { name: string }): Promise<HouseholdWithNames> {
    await assertNoOtherActiveHousehold(this.uow, scope);
    const household = Household.create({
      id: this.ids.next(),
      name: input.name,
      ownerId: scope.userId,
      now: this.clock.now(),
    });
    return await this.uow.run(scope, async (repos) => {
      await repos.households.create(scope, household);
      // A partir daqui o usuário é membro: o scope desta transação passa a incluir o casal.
      const extended: AccessScope = {
        userId: scope.userId,
        householdIds: [...scope.householdIds, household.id],
      };
      await repos.categories.insertDefaults(
        extended,
        { kind: 'household', householdId: household.id },
        defaultCategoriesFor('household'),
      );
      const created = await repos.households.findWithNames(extended, household.id);
      if (!created) throw new NotFoundError('Casal');
      return created;
    });
  }
}
