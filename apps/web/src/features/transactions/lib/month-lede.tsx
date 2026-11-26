import type { MonthlySummaryDto } from '@repo/shared';
import type { ReactNode } from 'react';
import { formatMoney, formatMonthName } from '@/lib/format';

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

/**
 * Frase do topo de Lançamentos (protótipo `lancHTML`): quantos lançamentos o mês tem e quanto
 * saiu/entrou — tudo do resumo da API (`/dashboard/summary`, mesma contagem do painel: mês em
 * andamento até hoje, mês futuro só o já lançado). Fala do mês, não dos filtros da lista.
 */
export function monthLede(
  summary: MonthlySummaryDto,
  household: boolean,
  /**
   * Lista em "Todo o período": a API não tem o total do período inteiro, então a frase é a do
   * mês corrente com o rótulo "Este mês:" na frente (e sem repetir o nome do mês).
   */
  thisMonthLabel = false,
): ReactNode {
  const body = sentence(summary, household, thisMonthLabel);
  return thisMonthLabel ? (
    <>
      <strong>Este mês:</strong> {body}
    </>
  ) : (
    body
  );
}

function sentence(summary: MonthlySummaryDto, household: boolean, short: boolean): ReactNode {
  const month = formatMonthName(summary.month);
  const when =
    summary.monthStatus === 'current'
      ? short
        ? 'até hoje'
        : `até hoje em ${month}`
      : summary.monthStatus === 'future'
        ? `já marcados para ${month}`
        : `em ${month}`;
  const money = (cents: number) => <strong>{formatMoney(cents)}</strong>;
  if (household) {
    if (summary.expenseCount === 0) return `Nenhuma despesa do casal ${when}.`;
    return (
      <>
        {plural(summary.expenseCount, 'despesa do casal', 'despesas do casal')} {when}, somando{' '}
        {money(summary.expenseCents)}.
      </>
    );
  }
  if (summary.count === 0) return `Nenhum lançamento ${when}.`;
  if (summary.monthStatus === 'future') {
    return (
      <>
        {plural(summary.count, 'lançamento', 'lançamentos')} {when}: {money(summary.expenseCents)}{' '}
        em despesas e {money(summary.incomeCents)} em receitas.
      </>
    );
  }
  return (
    <>
      {plural(summary.count, 'lançamento', 'lançamentos')} {when}. Saiu{' '}
      {money(summary.expenseCents)} e entrou {money(summary.incomeCents)}.
    </>
  );
}
