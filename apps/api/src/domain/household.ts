import { ConflictError, ValidationError } from './errors.js';

export type HouseholdRole = 'owner' | 'member';

/** Um casal tem no máximo 2 membros **ativos** no v1. */
export const HOUSEHOLD_MAX_MEMBERS = 2;

export interface HouseholdMember {
  readonly userId: string;
  readonly role: HouseholdRole;
  readonly joinedAt: Date;
  /** Saída do casal (participação arquivada, nunca apagada). `null`/ausente = ativo. */
  readonly leftAt?: Date | null;
  /** Reentrada mais recente (convite novo depois de ter saído). `joinedAt` original fica. */
  readonly rejoinedAt?: Date | null;
}

export interface HouseholdProps {
  readonly id: string;
  readonly name: string;
  readonly createdAt: Date;
  /** Casal sem membros ativos fica arquivado (ninguém acessa). */
  readonly archivedAt?: Date | null;
  readonly members: readonly HouseholdMember[];
}

function validateName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 60) {
    throw ValidationError.field('name', 'Nome do casal deve ter entre 1 e 60 caracteres');
  }
  return trimmed;
}

const isActive = (m: HouseholdMember): boolean => m.leftAt === undefined || m.leftAt === null;

export class Household {
  private constructor(private readonly props: HouseholdProps) {}

  /** Cria o casal com quem o criou como `owner`. */
  static create(input: { id: string; name: string; ownerId: string; now: Date }): Household {
    return new Household({
      id: input.id,
      name: validateName(input.name),
      createdAt: input.now,
      archivedAt: null,
      members: [{ userId: input.ownerId, role: 'owner', joinedAt: input.now, leftAt: null }],
    });
  }

  static restore(props: HouseholdProps): Household {
    return new Household(props);
  }

  get id(): string {
    return this.props.id;
  }

  get name(): string {
    return this.props.name;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get archivedAt(): Date | null {
    return this.props.archivedAt ?? null;
  }

  /**
   * Todos os membros (ativos e ex-membros) na ordem de entrada (desempate estável por
   * `userId`). A ordem define a cor fixa e é preservada depois que alguém sai.
   */
  get members(): readonly HouseholdMember[] {
    return [...this.props.members].sort(
      (a, b) => a.joinedAt.getTime() - b.joinedAt.getTime() || a.userId.localeCompare(b.userId),
    );
  }

  get activeMembers(): readonly HouseholdMember[] {
    return this.members.filter(isActive);
  }

  /** Membro **ativo** (pode ver, lançar, ser `paid_by` e fazer acertos). */
  isMember(userId: string): boolean {
    return this.props.members.some((m) => m.userId === userId && isActive(m));
  }

  /** Já participou (ativo ou ex-membro) — usado para manter o histórico. */
  wasMember(userId: string): boolean {
    return this.props.members.some((m) => m.userId === userId);
  }

  isFormerMember(userId: string): boolean {
    return this.wasMember(userId) && !this.isMember(userId);
  }

  isFull(): boolean {
    return this.activeMembers.length >= HOUSEHOLD_MAX_MEMBERS;
  }

  /** Posição de entrada (1 = primeiro), contando ex-membros. Define a cor fixa. */
  joinOrderOf(userId: string): number | undefined {
    const index = this.members.findIndex((m) => m.userId === userId);
    return index === -1 ? undefined : index + 1;
  }

  /** O outro membro **ativo** do casal, do ponto de vista de `userId`. */
  partnerOf(userId: string): HouseholdMember | undefined {
    return this.activeMembers.find((m) => m.userId !== userId);
  }

  /**
   * Início do período de acerto vigente: a mudança de participação mais recente — saída
   * (quando alguém sai o saldo está zerado — ver `LeaveHousehold`), reentrada ou entrada de
   * pessoa nova depois de uma saída (não herda o que quem ficou lançou sozinho). A primeira
   * entrada não reinicia. `null` = desde o início do casal.
   */
  get balanceEpoch(): Date | null {
    const leaves = this.props.members.flatMap((m) => (m.leftAt ? [m.leftAt.getTime()] : []));
    let latest: Date | null = null;
    for (const m of this.props.members) {
      const joinedAfterLeave = leaves.some((l) => l < m.joinedAt.getTime());
      for (const d of [m.leftAt, m.rejoinedAt, joinedAfterLeave ? m.joinedAt : null]) {
        if (d && (!latest || d.getTime() > latest.getTime())) latest = d;
      }
    }
    return latest;
  }

  addMember(userId: string, now: Date): Household {
    if (this.archivedAt) throw new ConflictError('Este casal foi encerrado');
    if (this.isMember(userId)) throw new ConflictError('Você já faz parte deste casal');
    if (this.isFull()) throw new ConflictError('Este casal já tem dois membros');
    if (this.wasMember(userId)) {
      // Reentrada (convite novo): reativa a mesma participação — a ordem de entrada (cor) fica.
      return new Household({
        ...this.props,
        members: this.props.members.map((m) =>
          m.userId === userId ? { ...m, leftAt: null, rejoinedAt: now } : m,
        ),
      });
    }
    return new Household({
      ...this.props,
      members: [...this.props.members, { userId, role: 'member', joinedAt: now, leftAt: null }],
    });
  }

  /** Arquiva a participação de `userId`; sem membros ativos, o casal é arquivado. */
  leave(userId: string, now: Date): Household {
    if (!this.isMember(userId)) throw new ConflictError('Você não faz parte deste casal');
    const members = this.props.members.map((m) =>
      m.userId === userId && isActive(m) ? { ...m, leftAt: now } : m,
    );
    const anyActive = members.some(isActive);
    return new Household({ ...this.props, members, archivedAt: anyActive ? null : now });
  }

  rename(name: string): Household {
    return new Household({ ...this.props, name: validateName(name) });
  }
}
