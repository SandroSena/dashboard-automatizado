import { createRoute } from '@tanstack/react-router';
import { authenticatedRoute } from '@/app/routes/authenticated-route';

/**
 * Status financeiro (ADR 0028): saldo transportado mês a mês, só pessoal e só de leitura. Sem
 * busca própria — sempre o mês corrente; `?escopo=casal` é ignorado (o cabeçalho deixa o
 * "Casal" indisponível nesta tela).
 */
export const balanceStatusRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/status-financeiro',
}).lazy(() => import('./balance-status-page').then((m) => m.Route));
