import type { Category } from '../../../domain/category.js';
import { NotFoundError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';

/** Arquiva (some dos seletores; histórico e agregações continuam). */
export class ArchiveCategory {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope, id: string): Promise<Category> {
    return await this.uow.run(scope, async ({ categories }) => {
      const current = await categories.findById(scope, id);
      if (!current) throw new NotFoundError('Categoria');
      const archived = current.archive(this.clock.now());
      await categories.save(scope, archived);
      return archived;
    });
  }
}
