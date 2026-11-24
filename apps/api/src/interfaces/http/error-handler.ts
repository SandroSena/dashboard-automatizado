import type { FastifyError, FastifyInstance } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
} from 'fastify-type-provider-zod';
import { TooManyRequestsError, UnauthenticatedError } from '../../application/errors.js';
import { ConflictError, isDomainError, type DomainError } from '../../domain/errors.js';
import { sendProblem } from './problem.js';

const DOMAIN_STATUS: Record<DomainError['code'], number> = {
  not_found: 404,
  forbidden: 403,
  validation_failed: 422,
  conflict: 409,
};

const toCode = (fastifyCode: string | undefined, status: number): string => {
  if (status === 415) return 'unsupported_media_type';
  if (status === 413) return 'payload_too_large';
  if (status === 404) return 'not_found';
  if (status === 405) return 'method_not_allowed';
  return fastifyCode ? fastifyCode.toLowerCase() : 'bad_request';
};

/**
 * Error handler único (ADR 0009): tudo vira `application/problem+json`. Nunca expõe stack,
 * SQL ou mensagens internas em 5xx.
 */
export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(error)) {
      const context = (error as { validationContext?: string }).validationContext ?? 'body';
      return sendProblem(reply, request, {
        status: 400,
        code: 'validation_failed',
        detail: 'Alguns campos estão inválidos.',
        errors: error.validation.map((v) => ({
          path: [context, ...v.instancePath.split('/').filter(Boolean)].join('.'),
          message: v.message ?? 'Valor inválido',
        })),
      });
    }

    if (isDomainError(error)) {
      const issues =
        'issues' in error ? (error.issues as { field: string; message: string }[]) : [];
      return sendProblem(reply, request, {
        status: DOMAIN_STATUS[error.code],
        code: (error instanceof ConflictError ? error.problemCode : undefined) ?? error.code,
        detail: error.message,
        ...(issues.length > 0
          ? { errors: issues.map((i) => ({ path: i.field, message: i.message })) }
          : {}),
        ...(error instanceof ConflictError && error.meta ? { meta: { ...error.meta } } : {}),
      });
    }

    if (error instanceof UnauthenticatedError) {
      return sendProblem(reply, request, { status: 401, code: error.code, detail: error.message });
    }

    if (error instanceof TooManyRequestsError) {
      void reply.header('retry-after', String(error.retryAfterSeconds));
      return sendProblem(reply, request, { status: 429, code: error.code, detail: error.message });
    }

    if (isResponseSerializationError(error)) {
      request.log.error({ err: error }, 'resposta fora do contrato');
      return sendProblem(reply, request, { status: 500, code: 'internal_error' });
    }

    const status = typeof error.statusCode === 'number' ? error.statusCode : 500;
    if (status >= 400 && status < 500) {
      return sendProblem(reply, request, {
        status,
        code: toCode(error.code, status),
        detail: error.message,
      });
    }

    request.log.error({ err: error }, 'erro inesperado');
    return sendProblem(reply, request, {
      status: 500,
      code: 'internal_error',
      detail: 'Algo deu errado do nosso lado. Tente novamente.',
    });
  });

  app.setNotFoundHandler((request, reply) =>
    sendProblem(reply, request, {
      status: 404,
      code: 'not_found',
      detail: 'Rota não encontrada.',
    }),
  );
}
