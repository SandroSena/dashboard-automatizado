import { z } from 'zod';
import type { Scope } from '@/components/layout/scope-tabs';

/**
 * Busca das telas logadas (pt-BR na URL):
 * - `escopo=pessoal|casal` — ausente ou inválido = pessoal;
 * - `lancamento` — abre a edição de um lançamento em qualquer tela;
 * - `compra` (id do grupo) e/ou `parcela` (id de uma parcela) — abre o painel "Compra
 *   parcelada" (Fase 6) marcando a parcela; `voltar` mostra "← Parcela N" (veio do editor);
 * - `previsto` — abre o painel "Previsto do mês" (a conta completa, §23.3) do bloco da visão
 *   geral; junto com `lancamento`/`editarRecorrente`, o editor mostra "← Previsto do mês";
 * - `editarRecorrente` — abre o editar de um recorrente por cima da tela (vindo do painel do
 *   previsto). Não é o `recorrente` da aba Recorrentes/Lançamentos, que tem outro sentido lá.
 */
export const scopeSearchSchema = z.object({
  escopo: z.enum(['pessoal', 'casal']).default('pessoal').catch('pessoal'),
  lancamento: z.uuid().optional().catch(undefined),
  compra: z.uuid().optional().catch(undefined),
  parcela: z.uuid().optional().catch(undefined),
  voltar: z.boolean().optional().catch(undefined),
  previsto: z.boolean().optional().catch(undefined),
  editarRecorrente: z.uuid().optional().catch(undefined),
});
export type ScopeSearch = z.output<typeof scopeSearchSchema>;
export type ScopeParam = ScopeSearch['escopo'];

export const scopeFromParam = (param: ScopeParam): Scope =>
  param === 'casal' ? 'couple' : 'personal';
export const paramFromScope = (scope: Scope): ScopeParam =>
  scope === 'couple' ? 'casal' : 'pessoal';
