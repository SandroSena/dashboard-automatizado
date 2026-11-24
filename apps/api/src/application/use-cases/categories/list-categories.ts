import type { Category, CategoryKind } from '../../../domain/category.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import { resolveContext, type ContextInput } from '../../support.js';

export interface ListCategoriesInput extends ContextInput {
  readonly kind?: CategoryKind | undefined;
  readonly includeArchived?: boolean;
}

export class ListCategories {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope, input: ListCategoriesInput): Promise<Category[]> {
    const context = resolveContext(scope, input);
    return await this.uow.run(scope, async ({ categories }) =>
      (await categories.listByContext(scope, context)).filter(
        (c) =>
          (input.includeArchived === true || !c.isArchived) &&
          (input.kind === undefined || c.kind === input.kind),
      ),
    );
  }
}
