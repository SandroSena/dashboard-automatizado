import { Category, type CategoryKind } from '../../../domain/category.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { IdGenerator } from '../../ports/system.js';
import { requireHousehold, resolveContext, type ContextInput } from '../../support.js';

export interface CreateCategoryInput extends ContextInput {
  readonly kind: CategoryKind;
  readonly name: string;
  /** Índice da paleta (1–16). Exclusivo com `customColor`; os dois ausentes → "Sem cor". */
  readonly colorIndex?: number | null | undefined;
  /** Cor livre `#rrggbb` (normalizada para minúsculo). Exclusiva com `colorIndex`. */
  readonly customColor?: string | null | undefined;
  readonly aliases?: readonly string[] | undefined;
}

/**
 * Categoria do usuário (sem `system_key`). Casal só aceita despesa. Nome repetido (mesmo tipo,
 * sem diferenciar maiúsculas, entre as ativas do contexto) → `ConflictError`
 * `category_name_taken` (índice único no banco).
 */
export class CreateCategory {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
  ) {}

  async execute(scope: AccessScope, input: CreateCategoryInput): Promise<Category> {
    const context = resolveContext(scope, input);
    return await this.uow.run(scope, async (repos) => {
      if (context.kind === 'household') await requireHousehold(repos, scope, context.householdId);
      const category = Category.create({
        id: this.ids.next(),
        context,
        kind: input.kind,
        systemKey: null,
        name: input.name,
        aliases: input.aliases ?? [],
        colorIndex: input.colorIndex ?? null,
        customColor: input.customColor ?? null,
      });
      await repos.categories.insert(scope, category);
      return category;
    });
  }
}
