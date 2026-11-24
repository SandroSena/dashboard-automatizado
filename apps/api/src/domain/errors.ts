/** Erros de domínio tipados. O error handler HTTP converte cada `code` num problem+json. */
export type DomainErrorCode = 'not_found' | 'forbidden' | 'validation_failed' | 'conflict';

export interface DomainIssue {
  /** Campo de domínio afetado (ex.: `amount`, `paidByUserId`). */
  readonly field: string;
  readonly message: string;
}

export abstract class DomainError extends Error {
  abstract readonly code: DomainErrorCode;

  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** Recurso inexistente **ou** fora do escopo do usuário (nunca revelar a diferença). */
export class NotFoundError extends DomainError {
  readonly code = 'not_found' as const;
  constructor(readonly resource: string) {
    super(`${resource} não encontrado`);
  }
}

export class ForbiddenError extends DomainError {
  readonly code = 'forbidden' as const;
  constructor(message = 'Ação não permitida') {
    super(message);
  }
}

export class ValidationError extends DomainError {
  readonly code = 'validation_failed' as const;
  constructor(
    message: string,
    readonly issues: readonly DomainIssue[] = [],
  ) {
    super(message);
  }

  static field(field: string, message: string): ValidationError {
    return new ValidationError(message, [{ field, message }]);
  }
}

export class ConflictError extends DomainError {
  readonly code = 'conflict' as const;
  constructor(
    message: string,
    /** Dados estruturados para o cliente (ex.: saldo pendente ao sair do casal). */
    readonly meta?: Readonly<Record<string, unknown>>,
    /** Código estável do problem+json (padrão: `conflict`), ex.: `already_in_household`. */
    readonly problemCode?: string,
  ) {
    super(message);
  }
}

export function isDomainError(value: unknown): value is DomainError {
  return value instanceof DomainError;
}
