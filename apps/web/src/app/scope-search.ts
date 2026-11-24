import { z } from 'zod';
import type { Scope } from '@/components/layout/scope-tabs';

/** `?escopo=pessoal|casal` (pt-BR na URL). Ausente ou inválido = pessoal. */
export const scopeSearchSchema = z.object({
  escopo: z.enum(['pessoal', 'casal']).default('pessoal').catch('pessoal'),
});
export type ScopeSearch = z.output<typeof scopeSearchSchema>;
export type ScopeParam = ScopeSearch['escopo'];

export const scopeFromParam = (param: ScopeParam): Scope =>
  param === 'casal' ? 'couple' : 'personal';
export const paramFromScope = (scope: Scope): ScopeParam =>
  scope === 'couple' ? 'casal' : 'pessoal';
