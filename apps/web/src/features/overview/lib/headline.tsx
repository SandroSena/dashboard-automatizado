import type { HeroFigure } from '@/components/dashboard/overview-hero';
import type { BudgetVsActualDto, ConsolidatedDto, MonthlySummaryDto } from '@repo/shared';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { inlineLinkClass } from '@/components/ui/text-link';
import { formatMoney, formatMonthName, formatMonthTitle } from '@/lib/format';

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

// ─── Topo do painel (redesenho premium, Fase 2) ────────────────────────────────────────────

/**
 * Frase de orçamento com o nome da categoria como link para os lançamentos dela no mês (quando
 * é uma categoria só). As faixas (`over`/`warning`) vêm da API.
 */
export function budgetTail(budgets: BudgetVsActualDto | undefined, month: string): ReactNode {
  if (!budgets) return null;
  const over = budgets.items.filter((i) => i.status === 'over');
  const warning = budgets.items.filter((i) => i.status === 'warning');
  const list = over.length > 0 ? over : warning;
  const [only] = list;
  if (!only) return null;
  if (list.length > 1) return budgetSentence(budgets);
  return (
    <>
      <Link
        to="/lancamentos"
        search={{ mes: month, categoria: only.category.id, tipo: 'despesa' }}
        className={inlineLinkClass}
      >
        {only.category.name}
      </Link>{' '}
      {over.length > 0 ? 'passou do orçamento.' : 'está perto do limite.'}
    </>
  );
}

export type { HeroFigure };

/**
 * Número principal do topo: o saldo do mês (da API). Mês futuro: o já lançado em gastos (o saldo
 * só faz sentido quando o mês começar — Fase 6).
 */
export function heroFigure(summary: MonthlySummaryDto): HeroFigure {
  const name = formatMonthName(summary.month);
  if (summary.monthStatus === 'future') {
    return { label: `Já lançado em ${name}`, cents: summary.expenseCents, negative: false };
  }
  const open = summary.isPartialMonth;
  const b = summary.balanceCents;
  if (b < 0 || summary.incomeCents === 0) {
    return {
      label: open ? 'Saldo até agora' : `Saldo de ${name}`,
      cents: b,
      negative: b < 0,
    };
  }
  return { label: open ? 'Sobram até agora' : `Sobraram em ${name}`, cents: b, negative: false };
}

/** Com a parte do casal ligada (P4): o saldo consolidado da API. */
export function consolidatedHeroFigure(c: ConsolidatedDto): HeroFigure {
  const name = formatMonthName(c.month);
  if (c.monthStatus === 'future') {
    return {
      label: `Já lançado em ${name}, com a sua parte do casal`,
      cents: c.totalExpenseCents,
      negative: false,
    };
  }
  const b = c.balanceCents;
  if (b < 0 || c.incomeCents === 0) {
    return { label: 'Saldo com a sua parte do casal', cents: b, negative: b < 0 };
  }
  return {
    label: c.isPartialMonth
      ? 'Sobram com a sua parte do casal'
      : `Sobraram em ${name}, com a sua parte do casal`,
    cents: b,
    negative: false,
  };
}

const withTail = (main: ReactNode, tail: ReactNode) => (
  <>
    {main}
    {tail ? <> {tail}</> : null}
  </>
);

/**
 * Frase de apoio do topo (o saldo já está no número grande): "Entrou R$ 12.480,00 e saiu
 * R$ 8.913,47 em novembro. <Restaurantes e delivery> passou do orçamento." Só números da API.
 */
export function heroLede(
  summary: MonthlySummaryDto,
  budgets: BudgetVsActualDto | undefined,
): ReactNode {
  const { incomeCents, expenseCents } = summary;
  if (summary.monthStatus === 'future') return futureLead(summary.month, expenseCents, incomeCents);
  const name = formatMonthName(summary.month);
  const open = summary.isPartialMonth;
  const tail = budgetTail(budgets, summary.month);
  if (incomeCents === 0 && expenseCents === 0) return 'Seu mês em números vai aparecer aqui.';
  if (incomeCents === 0) {
    return withTail(
      <>
        Saiu {strong(formatMoney(expenseCents))} {open ? `até agora em ${name}` : `em ${name}`}, sem
        receita lançada.
      </>,
      tail,
    );
  }
  return withTail(
    <>
      Entrou {strong(formatMoney(incomeCents))} e saiu {strong(formatMoney(expenseCents))}{' '}
      {open ? `até agora em ${name}` : `em ${name}`}.
    </>,
    tail,
  );
}

/** Frase de apoio com a parte do casal: pessoais + metade do casal, tudo da API. */
export function consolidatedHeroLede(
  c: ConsolidatedDto,
  budgets: BudgetVsActualDto | undefined,
): ReactNode {
  if (c.monthStatus === 'future') {
    return futureLead(c.month, c.totalExpenseCents, c.incomeCents, 'Com a sua parte do casal, ');
  }
  const name = formatMonthName(c.month);
  const tail = budgetTail(budgets, c.month);
  if (c.incomeCents === 0 && c.totalExpenseCents === 0) {
    return 'Seu mês em números vai aparecer aqui.';
  }
  return withTail(
    <>
      Entrou {strong(formatMoney(c.incomeCents))} e saiu {strong(formatMoney(c.totalExpenseCents))}{' '}
      {c.isPartialMonth ? 'até agora ' : ''}em {name}: {formatMoney(c.personalExpenseCents)}{' '}
      pessoais e {formatMoney(c.householdShareCents)} da sua parte do casal.
    </>,
    tail,
  );
}
