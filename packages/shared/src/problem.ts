import { z } from 'zod';

/** Item de erro de validação (campo + mensagem acionável). */
export const validationIssueSchema = z.object({
  path: z.string().describe('Caminho do campo, ex.: "body.amountCents"'),
  message: z.string(),
});
export type ValidationIssue = z.infer<typeof validationIssueSchema>;

/**
 * Corpo de erro RFC 9457 (`application/problem+json`). `code` é uma extensão estável para o
 * front/MCP decidirem a mensagem sem depender do texto de `detail`.
 */
export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string().optional(),
  instance: z.string().optional(),
  code: z.string(),
  errors: z.array(validationIssueSchema).optional(),
  /** Dados estruturados do erro (ex.: saldo pendente ao sair do casal). */
  meta: z.record(z.string(), z.unknown()).optional(),
});
export type Problem = z.infer<typeof problemSchema>;
