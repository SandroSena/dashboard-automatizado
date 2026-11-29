import { paymentMethodSchema, yearMonthSchema } from '@repo/shared';
import { createRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { authenticatedRoute } from '@/app/routes/authenticated-route';
import { BANK_URL_VALUES } from '@/lib/labels';

/**
 * Filtros da lista na URL (pt-BR): `mes`, `categoria`, `tipo`, `pagamento`,
 * `banco=bradesco|itau|nubank|outros|sem` (só pessoais; ignorado no casal), `contexto=todos`
 * (pessoal + casal; sem ele, segue o escopo Pessoal/Casal do cabeçalho), `q` (busca),
 * `parcelados` (só compras parceladas — Fase 6), `recorrente` (gerados por um recorrente) e `ver=dia` (com `parcelados`, a lista por dia
 * em vez de por compra). Inválidos são ignorados. `lancamento`/`compra` (abrir edição e
 * compra parcelada) valem em qualquer tela logada (`scopeSearchSchema`).
 */
export const transactionsSearchSchema = z.object({
  mes: yearMonthSchema.optional().catch(undefined),
  categoria: z.uuid().optional().catch(undefined),
  tipo: z.enum(['despesa', 'receita']).optional().catch(undefined),
  pagamento: paymentMethodSchema.optional().catch(undefined),
  banco: z.enum(BANK_URL_VALUES).optional().catch(undefined),
  contexto: z.enum(['todos']).optional().catch(undefined),
  q: z.string().trim().min(1).max(100).optional().catch(undefined),
  parcelados: z.boolean().optional().catch(undefined),
  ver: z.enum(['dia']).optional().catch(undefined),
  /** Só os gerados por um recorrente ("Ver lançamentos" do recorrente — ADR 0027). */
  recorrente: z.uuid().optional().catch(undefined),
  /**
   * `proximos=aberto`: a seção "Próximos lançamentos/Próximas parcelas" já vem aberta ("Ver em
   * Lançamentos" do painel do Previsto do mês); fechar e abrir de novo continua na mão de quem vê.
   */
  proximos: z.enum(['aberto']).optional().catch(undefined),
});
export type TransactionsSearch = z.output<typeof transactionsSearchSchema>;

export const transactionsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/lancamentos',
  validateSearch: transactionsSearchSchema,
}).lazy(() => import('./transactions-page').then((m) => m.Route));
