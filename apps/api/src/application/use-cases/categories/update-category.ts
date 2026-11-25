import type { Category } from '../../../domain/category.js';
import { NotFoundError } from '../../../domain/errors.js';
import { assertPersonalCategory, type CategoryChangeOptions } from './personal-only.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';

export interface UpdateCategoryInput {
  readonly name?: string | undefined;
  /**
   * Cor: informar `colorIndex` e/ou `customColor` substitui a cor inteira (o omitido vira
   * `null`); os dois `undefined` mantêm a cor atual.
   */
  readonly colorIndex?: number | null | undefined;
  readonly customColor?: string | null | undefined;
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
        name: input.name,
        colorIndex: input.colorIndex,
        customColor: input.customColor,
        aliases: input.aliases,
      });
      await categories.save(scope, updated);
      return updated;
    });
  }
}
