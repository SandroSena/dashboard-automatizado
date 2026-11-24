import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import type { z } from 'zod';
import { fieldErrorsFromProblem } from './api-client';

/**
 * Aplica no formulário os erros de campo de um problem+json (`errors[]` ou `code` mapeado) e
 * foca o primeiro campo com erro. Devolve `true` se algum campo recebeu erro — senão o chamador
 * mostra o erro geral do formulário.
 */
export function applyServerFieldErrors<TValues extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<TValues>,
  fields: readonly Path<TValues>[],
  codeToField: Partial<Record<string, Path<TValues>>> = {},
): boolean {
  const errors = fieldErrorsFromProblem(error, fields, codeToField);
  errors.forEach((e, i) => {
    setError(e.field, { type: 'server', message: e.message }, { shouldFocus: i === 0 });
  });
  return errors.length > 0;
}

/**
 * Mensagens pt-BR por campo para os issues do Zod: os schemas de `@repo/shared` definem a regra
 * (iguais ao servidor); o texto é da interface. Passe em `zodResolver(schema, { error })`.
 */
export function fieldErrorMap<T extends string>(
  messages: Record<T, (issue: z.core.$ZodRawIssue) => string>,
): z.core.$ZodErrorMap {
  return (issue) => {
    const field = issue.path?.[0];
    if (typeof field !== 'string' || !(field in messages)) return undefined;
    return messages[field as T](issue);
  };
}
