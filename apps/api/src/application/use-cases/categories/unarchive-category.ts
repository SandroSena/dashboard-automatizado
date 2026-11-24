import type { Category } from '../../../domain/category.js';
import { NotFoundError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';

/** Reativa. Conflito (409) se já existir categoria ativa com o mesmo nome. */
export class UnarchiveCategory {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope, id: string): Promise<Category> {
    return await this.uow.run(scope, async ({ categories }) => {
      const current = await categories.findById(scope, id);
      if (!current) throw new NotFoundError('Categoria');
      const active = current.unarchive();
      await categories.save(scope, active);
      return active;
    });
  }
}
