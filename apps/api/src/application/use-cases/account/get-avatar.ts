import type { Avatar } from '../../../domain/avatar.js';
import { NotFoundError } from '../../../domain/errors.js';
import type { AccessScope } from '../../access-scope.js';
import type { UnitOfWork } from '../../ports/repositories.js';

/**
 * Foto de perfil de `userId`, se visível ao scope: o próprio usuário ou membro **ativo** de um
 * casal ativo do scope (repositório + RLS). Inexistente e não visível dão o mesmo 404.
 */
export class GetAvatar {
  constructor(private readonly uow: UnitOfWork) {}

  async execute(scope: AccessScope, userId: string): Promise<Avatar> {
    const avatar = await this.uow.run(scope, ({ avatars }) => avatars.find(scope, userId));
    if (!avatar) throw new NotFoundError('Foto');
    return avatar;
  }
}
