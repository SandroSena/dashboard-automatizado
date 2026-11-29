import { ConflictError, NotFoundError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import { assertPersonalCategory, type CategoryChangeOptions } from './personal-only.js';

/**
 * Apaga uma categoria **criada pelo usuário** e sem lançamentos. Com lançamentos, ou se for
 * padrão (`system_key`), a saída é arquivar (409 com a orientação). Os orçamentos da categoria
 * são apagados junto (FK `on delete cascade`).
 */
export class DeleteCategory {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(
    scope: AccessScope,
    id: string,
    options: CategoryChangeOptions = {},
  ): Promise<{ name: string }> {
    return await this.uow.run(scope, async ({ categories }) => {
      const current = await categories.findById(scope, id);
      if (!current) throw new NotFoundError('Categoria');
      if (options.personalOnly) assertPersonalCategory(current);
      if (current.systemKey !== null) {
        throw new ConflictError(
          'Categorias padrão não podem ser apagadas; arquive-a.',
          undefined,
          'category_is_default',
        );
      }
      if (await categories.hasTransactions(scope, id)) {
        throw new ConflictError(
          'Esta categoria tem lançamentos; arquive-a em vez de apagar.',
          undefined,
          'category_has_transactions',
        );
      }
      if (await categories.hasRecurring(scope, id)) {
        throw new ConflictError(
          'Esta categoria é usada por um gasto recorrente; arquive-a em vez de apagar.',
          undefined,
          'category_has_recurring',
        );
      }
      await categories.delete(scope, id);
      return { name: current.name };
    });
  }
}
