import { ConflictError, NotFoundError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';

/**
 * Apaga uma categoria **criada pelo usuário** e sem lançamentos. Com lançamentos, ou se for
 * padrão (`system_key`), a saída é arquivar (409 com a orientação).
 */
export class DeleteCategory {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope, id: string): Promise<void> {
    await this.uow.run(scope, async ({ categories }) => {
      const current = await categories.findById(scope, id);
      if (!current) throw new NotFoundError('Categoria');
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
      await categories.delete(scope, id);
    });
  }
}
