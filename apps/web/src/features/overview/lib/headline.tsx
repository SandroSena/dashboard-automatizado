import type { BudgetVsActualDto, ConsolidatedDto, MonthlySummaryDto } from '@repo/shared';
import type { ReactNode } from 'react';
import { formatMoney, formatMonthTitle, formatPercent } from '@/lib/format';

const strong = (text: string) => <strong className="font-semibold">{text}</strong>;

/** Frase sobre orçamentos a partir das faixas calculadas pela API. */
export function budgetSentence(budgets: BudgetVsActualDto | undefined): string {
  if (!budgets) return '';
  const over = budgets.items.filter((i) => i.status === 'over');
  const warning = budgets.items.filter((i) => i.status === 'warning');
  const [firstOver] = over;
  if (firstOver) {
    return over.length === 1
      ? `${firstOver.category.name} passou do orçamento.`
      : `${String(over.length)} categorias passaram do orçamento.`;
  }
  const [firstWarning] = warning;
  if (firstWarning) {
    return warning.length === 1
      ? `${firstWarning.category.name} está perto do limite.`
      : `${String(warning.length)} categorias estão perto do limite.`;
  }
  return '';
}

/**
 * Manchete num mês futuro (Fase 6): "Em março de 2027 já estão lançados R$ 602,81 em gastos."
 * Sem frase de orçamento nem "guardou": o mês ainda não começou.
 */
export function futureLead(
  month: string,
  expenseCents: number,
  incomeCents: number,
  prefix = '',
): ReactNode {
  const name = formatMonthTitle(month);
  const start = prefix ? `${prefix}em` : 'Em';
  if (expenseCents === 0 && incomeCents === 0) return `Nada lançado em ${name} ainda.`;
  if (expenseCents === 0) {
    return (
      <>
        {start} {name} já estão lançados {strong(formatMoney(incomeCents))} em receitas.
      </>
    );
  }
  return (
    <>
      {start} {name} já estão lançados {strong(formatMoney(expenseCents))} em gastos
      {incomeCents > 0 ? <> e {strong(formatMoney(incomeCents))} em receitas</> : null}.
    </>
  );
}

/**
 * Frase-resposta da manchete (Fase 7, opção A): "Sobram R$ 6.224,89 até agora: entrou
 * R$ 13.000,00 e saiu R$ 6.775,11 em novembro." Num mês fechado, "Sobraram … em outubro". Segue
 * a frase de orçamento, se houver. Só escreve com os números prontos da API.
 */
export function headlineLead(
  summary: MonthlySummaryDto,
  budgets: BudgetVsActualDto | undefined,
): ReactNode {
  const { incomeCents, expenseCents, balanceCents } = summary;
  if (summary.monthStatus === 'future') return futureLead(summary.month, expenseCents, incomeCents);
  const tail = budgetSentence(budgets);
  const withTail = (main: ReactNode) => (
    <>
      {main}
      {tail ? ` ${tail}` : null}
    </>
  );
  const name = formatMonthTitle(summary.month).replace(/ de \d{4}$/, '');
  const open = summary.isPartialMonth;
  const flows = (
    <>
      entrou {formatMoney(incomeCents)} e saiu {formatMoney(expenseCents)}
    </>
  );

  if (incomeCents === 0 && expenseCents === 0) return 'Seu mês em números vai aparecer aqui.';
  if (incomeCents === 0) {
    return withTail(
      <>
        Saiu {strong(formatMoney(expenseCents))} {open ? `até agora em ${name}` : `em ${name}`}, sem
        receita lançada.
      </>,
    );
  }
  if (balanceCents < 0) {
    return withTail(
      <>
        Saiu {strong(formatMoney(-balanceCents))} a mais do que entrou
        {open ? ' até agora' : ` em ${name}`}: {flows}.
      </>,
    );
  }
  return withTail(
    open ? (
      <>
        Sobram {strong(formatMoney(balanceCents))} até agora: {flows} em {name}.
      </>
    ) : (
      <>
        Sobraram {strong(formatMoney(balanceCents))} em {name}: {flows}.
      </>
    ),
  );
}

/**
 * Frase-resposta com o consolidado ligado (§16: tudo muda junto): "Com a sua parte do casal,
 * sobraram R$ 2.791,78 — 22,4% do que você recebeu." O percentual é o saldo consolidado (da API)
 * sobre o recebido (da API), só para exibir.
 */
export function consolidatedLead(
  c: ConsolidatedDto,
  budgets: BudgetVsActualDto | undefined,
): ReactNode {
  if (c.monthStatus === 'future') {
    return futureLead(c.month, c.totalExpenseCents, c.incomeCents, 'Com a sua parte do casal, ');
  }
  const tail = budgetSentence(budgets);
  const withTail = (main: ReactNode) => (
    <>
      {main}
      {tail ? ` ${tail}` : null}
    </>
  );
  const { incomeCents, totalExpenseCents, balanceCents } = c;
  if (incomeCents === 0 && totalExpenseCents === 0) return 'Seu mês em números vai aparecer aqui.';
  if (incomeCents === 0) {
    return withTail(
      <>
        Com a sua parte do casal, você gastou {strong(formatMoney(totalExpenseCents))}
        {c.isPartialMonth ? ' até agora' : ' no mês'}.
      </>,
    );
  }
  if (balanceCents < 0) {
    return withTail(
      <>
        Com a sua parte do casal, você gastou {strong(formatMoney(-balanceCents))} a mais do que
        recebeu.
      </>,
    );
  }
  return withTail(
    <>
      Com a sua parte do casal, sobraram {strong(formatMoney(balanceCents))} —{' '}
      {strong(formatPercent(balanceCents / incomeCents))} do que você recebeu.
    </>,
  );
}
