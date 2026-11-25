import type { Category } from '../../../domain/category.js';
import { NotFoundError } from '../../../domain/errors.js';
import { assertPersonalCategory, type CategoryChangeOptions } from './personal-only.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';

export interface UpdateCategoryInput {
  readonly name?: string | undefined;
  /** `null` tira a cor ("Sem cor"); `undefined` mantém. */
  readonly colorIndex?: number | null | undefined;
  readonly aliases?: readonly string[] | undefined;
}

/** Renomear/recolorir não altera a `system_key` (ADR 0012). */
export class UpdateCategory {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(
    scope: AccessScope,
    id: string,
    input: UpdateCategoryInput,
    options: CategoryChangeOptions = {},
  ): Promise<Category> {
    return await this.uow.run(scope, async ({ categories }) => {
      const current = await categories.findById(scope, id);
      if (!current) throw new NotFoundError('Categoria');
      if (options.personalOnly) assertPersonalCategory(current);
      const updated = current.update({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.colorIndex !== undefined ? { colorIndex: input.colorIndex } : {}),
        ...(input.aliases !== undefined ? { aliases: input.aliases } : {}),
      });
      await categories.save(scope, updated);
      return updated;
    });
  }
}
