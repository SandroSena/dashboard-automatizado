import { ValidationError } from './errors.js';

/** Token pessoal (ADR 0005): `fin_pat_<prefixo8>_<segredo>`. */
export const PERSONAL_TOKEN_PREFIX = 'fin_pat_';
export const TOKEN_SCOPES = ['read', 'write'] as const;
export type TokenScope = (typeof TOKEN_SCOPES)[number];

const PREFIX_RE = /^[A-Za-z0-9]{8}$/;
const SECRET_RE = /^[A-Za-z0-9_-]{32,128}$/;

export function formatPersonalToken(prefix: string, secret: string): string {
  return `${PERSONAL_TOKEN_PREFIX}${prefix}_${secret}`;
}

/** Separa prefixo e segredo; `null` se o formato não confere (sem revelar o motivo). */
export function parsePersonalToken(raw: string): { prefix: string; secret: string } | null {
  if (!raw.startsWith(PERSONAL_TOKEN_PREFIX)) return null;
  const rest = raw.slice(PERSONAL_TOKEN_PREFIX.length);
  const prefix = rest.slice(0, 8);
  const secret = rest.slice(9);
  if (rest[8] !== '_' || !PREFIX_RE.test(prefix) || !SECRET_RE.test(secret)) return null;
  return { prefix, secret };
}

export interface PersonalTokenProps {
  readonly id: string;
  readonly userId: string;
  readonly name: string;
  readonly prefix: string;
  /** SHA-256 (hex) do segredo. */
  readonly tokenHash: string;
  readonly scopes: readonly TokenScope[];
  readonly createdAt: Date;
  readonly lastUsedAt: Date | null;
  readonly expiresAt: Date | null;
  readonly revokedAt: Date | null;
}

export class PersonalToken {
  private constructor(readonly props: PersonalTokenProps) {}

  static create(input: {
    id: string;
    userId: string;
    name: string;
    prefix: string;
    tokenHash: string;
    scopes: readonly TokenScope[];
    now: Date;
    expiresInDays?: number;
  }): PersonalToken {
    const name = input.name.trim();
    if (name.length < 1 || name.length > 60) {
      throw ValidationError.field('name', 'Nome do token deve ter entre 1 e 60 caracteres');
    }
    const scopes = [...new Set(input.scopes)];
    if (!scopes.includes('read')) throw ValidationError.field('scopes', 'Inclua o escopo read');
    if (!PREFIX_RE.test(input.prefix)) throw ValidationError.field('prefix', 'Prefixo inválido');
    return new PersonalToken({
      id: input.id,
      userId: input.userId,
      name,
      prefix: input.prefix,
      tokenHash: input.tokenHash,
      scopes,
      createdAt: input.now,
      lastUsedAt: null,
      expiresAt:
        input.expiresInDays !== undefined
          ? new Date(input.now.getTime() + input.expiresInDays * 86_400_000)
          : null,
      revokedAt: null,
    });
  }

  static restore(props: PersonalTokenProps): PersonalToken {
    return new PersonalToken(props);
  }

  isActive(now: Date): boolean {
    if (this.props.revokedAt) return false;
    return !this.props.expiresAt || this.props.expiresAt.getTime() > now.getTime();
  }

  allows(scope: TokenScope): boolean {
    return this.props.scopes.includes(scope);
  }
}
