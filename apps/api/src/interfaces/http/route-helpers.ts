import { problemSchema } from '@repo/shared';

/** Respostas de erro documentadas (problem+json) comuns às rotas protegidas. */
export const errorResponses = {
  400: problemSchema,
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  422: problemSchema,
  429: problemSchema,
} as const;

/** Sessão (cookie) ou token pessoal `Authorization: Bearer fin_pat_…`. */
export const anyAuth: { [label: string]: string[] }[] = [
  { sessionCookie: [] },
  { bearerToken: [] },
];
/** Só sessão do navegador. */
export const sessionAuth: { [label: string]: string[] }[] = [{ sessionCookie: [] }];
