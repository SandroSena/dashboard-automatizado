import type { Problem, ValidationIssue } from '@repo/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

export const PROBLEM_CONTENT_TYPE = 'application/problem+json';

const TITLES: Record<number, string> = {
  400: 'Requisição inválida',
  401: 'Não autenticado',
  403: 'Acesso negado',
  404: 'Não encontrado',
  405: 'Método não permitido',
  409: 'Conflito',
  413: 'Conteúdo grande demais',
  415: 'Tipo de conteúdo não suportado',
  422: 'Dados inválidos',
  429: 'Muitas requisições',
  500: 'Erro interno',
  503: 'Serviço indisponível',
};

/** `type` estável por código (URN: não precisa ser resolvível — RFC 9457 §3.1.1). */
export const problemType = (code: string): string => `urn:financas:problem:${code}`;

export function buildProblem(input: {
  status: number;
  code: string;
  detail?: string;
  instance?: string;
  errors?: ValidationIssue[];
  meta?: Record<string, unknown>;
}): Problem {
  return {
    type: problemType(input.code),
    title: TITLES[input.status] ?? (input.status >= 500 ? 'Erro interno' : 'Erro'),
    status: input.status,
    code: input.code,
    ...(input.detail !== undefined ? { detail: input.detail } : {}),
    ...(input.instance !== undefined ? { instance: input.instance } : {}),
    ...(input.errors !== undefined ? { errors: input.errors } : {}),
    ...(input.meta !== undefined ? { meta: input.meta } : {}),
  };
}

export function sendProblem(
  reply: FastifyReply,
  request: FastifyRequest,
  input: Omit<Parameters<typeof buildProblem>[0], 'instance'>,
): FastifyReply {
  const body = buildProblem({ ...input, instance: request.url.split('?')[0] });
  return reply.status(body.status).type(PROBLEM_CONTENT_TYPE).send(body);
}
