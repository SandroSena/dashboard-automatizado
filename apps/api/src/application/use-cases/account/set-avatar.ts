import { Avatar } from '../../../domain/avatar.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock } from '../../ports/system.js';

/**
 * Troca (ou define) a foto de perfil do usuário do scope — Preferências, só com sessão. Os bytes
 * já chegam decodificados; o domínio valida tamanho e tipo pelos magic bytes (422). O dono vem do
 * scope, nunca do cliente.
 */
export class SetAvatar {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope, content: Uint8Array): Promise<Avatar> {
    const avatar = Avatar.create({ userId: scope.userId, content, now: this.clock.now() });
    return await this.uow.run(scope, ({ avatars }) => avatars.save(scope, avatar));
  }
}
