import { ValidationError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { ProfileChanges, UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';

export interface UpdateProfileInput {
  readonly displayName?: string | undefined;
  /** `true` = dispensar a dica do "Editar painel" (hora do Clock, nunca do cliente). */
  readonly dashboardHintDismissed?: true | undefined;
}

/** Preferências: nome de exibição (saudação e telas do casal) e dica do "Editar painel". */
export class UpdateProfile {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope, input: UpdateProfileInput): Promise<void> {
    const now = this.clock.now();
    let changes: ProfileChanges = {};
    if (input.displayName !== undefined) {
      const displayName = input.displayName.trim();
      if (displayName.length < 1 || displayName.length > 60) {
        throw ValidationError.field('displayName', 'Nome deve ter entre 1 e 60 caracteres');
      }
      changes = { ...changes, displayName };
    }
    if (input.dashboardHintDismissed === true) {
      changes = { ...changes, dashboardHintDismissedAt: now };
    }
    if (Object.keys(changes).length === 0) {
      throw new ValidationError('Informe ao menos um campo');
    }
    await this.uow.run(scope, ({ users }) => users.updateProfile(scope, changes, now));
  }
}
