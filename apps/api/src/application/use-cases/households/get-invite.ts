import { NotFoundError } from '../../../domain/errors.js';
import type { InviteStatus } from '../../../domain/invite.js';
import type { UnitOfWork } from '../../ports/repositories.js';
import type { Clock, SecretGenerator } from '../../ports/system.js';

export interface InvitePreview {
  readonly status: InviteStatus;
  /** Só quando pendente (mínimo de dados para a tela de aceite). */
  readonly householdName: string | null;
  readonly invitedByName: string | null;
  readonly expiresAt: Date;
  readonly emailRestricted: boolean;
}

/** Tela de aceite: dados mínimos do convite pelo token (sem sessão). */
export class GetInvite {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly secrets: SecretGenerator,
  ) {}

  async execute(token: string): Promise<InvitePreview> {
    const tokenHash = this.secrets.sha256Hex(token);
    return await this.uow.runInvite({ tokenHash }, async (repos) => {
      const invite = await repos.findInvite();
      if (!invite) throw new NotFoundError('Convite');
      const status = invite.status(this.clock.now());
      const names = status === 'pending' ? await repos.previewNames(invite) : null;
      return {
        status: names || status !== 'pending' ? status : 'revoked',
        householdName: names?.householdName ?? null,
        invitedByName: names?.invitedByName ?? null,
        expiresAt: invite.props.expiresAt,
        emailRestricted: invite.props.email !== null,
      };
    });
  }
}
