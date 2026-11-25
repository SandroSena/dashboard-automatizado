import type { Category } from '../../../domain/category.js';
import { ForbiddenError } from '../../../domain/errors.js';

export interface CategoryChangeOptions {
  /**
   * Só categorias pessoais do usuário (canal MCP: pelo Claude cada pessoa mexe só nas suas;
   * as do casal ficam para a tela Categorias). Categoria de outro usuário já é 404 pelo scope.
   */
  readonly personalOnly?: boolean;
}

export function assertPersonalCategory(category: Category): void {
  if (category.context.kind !== 'personal') {
    throw new ForbiddenError(
      'Esta é uma categoria do casal; aqui só dá para alterar ou excluir categorias pessoais. As do casal se gerenciam pela tela Categorias do app.',
    );
  }
}
