import { problemSchema, type Problem } from '@repo/shared';
import type { z } from 'zod';

/**
 * Cliente HTTP da API (mesma origem — ADR 0016). O navegador envia `Origin` sozinho nos métodos
 * não seguros (a API exige para CSRF) e o cookie httpOnly da sessão vai por `credentials`.
 * Erros chegam como `application/problem+json` (RFC 9457) e viram `ApiError` tipado.
 */

/** Códigos sintetizados pelo cliente quando a resposta não traz um problem+json válido. */
export const CLIENT_ERROR_CODES = {
  network: 'network_error',
  invalidResponse: 'invalid_response',
} as const;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly problem: Problem;
  /** Segundos de `Retry-After` (429), quando informado. */
  readonly retryAfterSeconds: number | undefined;

  constructor(problem: Problem, retryAfterSeconds?: number) {
    super(problem.detail ?? problem.title);
    this.name = 'ApiError';
    this.status = problem.status;
    this.code = problem.code;
    this.problem = problem;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;

export const isUnauthenticated = (e: unknown): boolean => isApiError(e) && e.status === 401;

export const isRateLimited = (e: unknown): boolean => isApiError(e) && e.status === 429;

function syntheticProblem(status: number, code: string, detail?: string): Problem {
  return {
    type: `urn:financas:problem:${code}`,
    title: status === 0 ? 'Sem conexão' : 'Erro',
    status,
    code,
    ...(detail !== undefined ? { detail } : {}),
  };
}

/** `Retry-After` em segundos (aceita número ou data HTTP). */
export function parseRetryAfter(value: string | null, now: Date = new Date()): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return seconds >= 0 ? Math.ceil(seconds) : undefined;
  const at = Date.parse(value);
  if (Number.isNaN(at)) return undefined;
  return Math.max(0, Math.ceil((at - now.getTime()) / 1000));
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (text.length === 0) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

async function toApiError(res: Response): Promise<ApiError> {
  const body = await readJson(res);
  const parsed = problemSchema.safeParse(body);
  const problem = parsed.success ? parsed.data : syntheticProblem(res.status, `http_${res.status}`);
  return new ApiError(problem, parseRetryAfter(res.headers.get('retry-after')));
}

export interface ApiRequestOptions<TSchema extends z.ZodType | undefined> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Corpo JSON. */
  body?: unknown;
  /** Valida a resposta com o schema do contrato (`@repo/shared`). */
  schema?: TSchema;
  signal?: AbortSignal;
}

type Result<TSchema> = TSchema extends z.ZodType ? z.output<TSchema> : unknown;

/**
 * `fetch` same-origin para `/api/*`. Lança `ApiError` em resposta ≥ 400, falha de rede
 * (`status` 0) ou corpo fora do contrato.
 */
export async function apiRequest<TSchema extends z.ZodType | undefined = undefined>(
  path: string,
  options: ApiRequestOptions<TSchema> = {},
): Promise<Result<TSchema>> {
  const { method = 'GET', body, schema, signal } = options;
  const headers = new Headers({ accept: 'application/json, application/problem+json' });
  if (body !== undefined) headers.set('content-type', 'application/json');

  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers,
      credentials: 'same-origin',
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      ...(signal ? { signal } : {}),
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new ApiError(
      syntheticProblem(
        0,
        CLIENT_ERROR_CODES.network,
        'Não foi possível falar com o servidor. Verifique sua conexão e tente de novo.',
      ),
    );
  }

  if (!res.ok) throw await toApiError(res);

  const data = await readJson(res);
  if (!schema) return data as Result<TSchema>;
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new ApiError(
      syntheticProblem(
        res.status,
        CLIENT_ERROR_CODES.invalidResponse,
        'Resposta inesperada do servidor.',
      ),
    );
  }
  return parsed.data as Result<TSchema>;
}

/** "Tente de novo em 15 minutos." — arredonda para cima. */
export function formatRetryAfter(seconds: number | undefined): string {
  if (seconds === undefined || seconds <= 0) return 'Tente de novo em alguns minutos.';
  if (seconds < 60) {
    const s = Math.ceil(seconds);
    return `Tente de novo em ${s} ${s === 1 ? 'segundo' : 'segundos'}.`;
  }
  const minutes = Math.ceil(seconds / 60);
  return `Tente de novo em ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}.`;
}

const GENERIC_MESSAGE = 'Algo deu errado do nosso lado. Tente de novo em instantes.';

/** Mensagem pt-BR para exibir ao usuário a partir de qualquer erro. */
export function errorMessage(error: unknown): string {
  if (!isApiError(error)) return GENERIC_MESSAGE;
  if (error.status === 429)
    return `Muitas tentativas. ${formatRetryAfter(error.retryAfterSeconds)}`;
  if (error.status >= 500) return GENERIC_MESSAGE;
  return error.problem.detail ?? GENERIC_MESSAGE;
}

export interface FieldError<TField extends string> {
  field: TField;
  message: string;
}

/**
 * Erros de campo de um problem+json: os itens de `errors` (`path` "body.email" → "email") e,
 * para APIs que só devolvem `code` (Better Auth), o mapa `codeToField`.
 */
export function fieldErrorsFromProblem<TField extends string>(
  error: unknown,
  fields: readonly TField[],
  codeToField: Partial<Record<string, TField>> = {},
): FieldError<TField>[] {
  if (!isApiError(error)) return [];
  const known = (name: string): name is TField => (fields as readonly string[]).includes(name);
  const out: FieldError<TField>[] = [];
  for (const issue of error.problem.errors ?? []) {
    const name = issue.path.replace(/^body\./, '').split('.')[0] ?? '';
    if (known(name) && !out.some((e) => e.field === name)) {
      out.push({ field: name, message: issue.message });
    }
  }
  const byCode = codeToField[error.code];
  if (out.length === 0 && byCode !== undefined) {
    out.push({ field: byCode, message: error.problem.detail ?? GENERIC_MESSAGE });
  }
  return out;
}
