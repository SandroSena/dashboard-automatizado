/** Erros da camada de aplicação (não são regras de domínio). */
export class UnauthenticatedError extends Error {
  readonly code = 'unauthenticated' as const;
  constructor(message = 'Faça login para continuar') {
    super(message);
    this.name = 'UnauthenticatedError';
  }
}

export class TooManyRequestsError extends Error {
  readonly code = 'too_many_requests' as const;
  constructor(readonly retryAfterSeconds: number) {
    super('Muitas tentativas. Tente novamente em alguns minutos.');
    this.name = 'TooManyRequestsError';
  }
}
