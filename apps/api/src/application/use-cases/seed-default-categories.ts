import type { FinancialContext } from '../../domain/context.js';
import { defaultCategoriesFor } from '../../domain/default-categories.js';
import { NotFoundError } from '../../domain/errors.js';
import { isContextInScope, type AccessScope } from '../access-scope.js';
import type { UnitOfWork } from '../ports/repositories.js';

/**
 * Cria as categorias padrão pt-BR do contexto (idempotente). Chamado no cadastro (pessoal,
 * todas) e na criação de um casal (só despesas).
 */
export class SeedDefaultCategories {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope, context: FinancialContext): Promise<number> {
    if (!isContextInScope(scope, context)) throw new NotFoundError('Contexto');
    const defaults = defaultCategoriesFor(context.kind);
    return this.uow.run(scope, ({ categories }) =>
      categories.insertDefaults(scope, context, defaults),
    );
  }
}
