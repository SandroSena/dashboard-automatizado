import type { BalanceStatusDto } from '@repo/shared';
import { ChevronDown } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { useId, useRef, useState, type ReactNode } from 'react';
import { MoneyText } from '@/components/ui/money-text';
import { SectionBlock } from '@/components/ui/section-header';
import { inlineLinkClass } from '@/components/ui/text-link';
import {
  addMonths,
  formatDateNumeric,
  formatMonthName,
  formatMoney,
  monthRange,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import { dayMonthText, itemsLine, periodText, plural } from '../lib/text';
import { BalanceText } from './balance-text';

type Current = NonNullable<BalanceStatusDto['current']>;
type StartingPoint = BalanceStatusDto['startingPoint'];

interface Item {
  key: string;
  date: string;
  label: string;
  /** Centavos com sinal (receita +, gasto −). */
  cents: number;
}

/** Acima disto a lista ganha um "Esconder" também no fim (não precisa voltar rolando). */
const LONG_LIST = 10;

/**
 * Botão de texto que abre/fecha a lista: alvo de toque maior que o desenho (pseudo-elemento —
 * 24px visíveis, ~40px no dedo), sem seleção no toque longo e com cor no `:active`.
 */
const toggleClass =
  "focus-ring transition-fast relative inline-flex min-h-6 items-center gap-1 rounded-sm text-body-sm text-text-subtle select-none underline-offset-4 before:absolute before:-inset-x-1.5 before:-inset-y-2 before:content-[''] hover:text-text hover:underline active:text-text";

/** Linha da conta: rótulo + apoio à esquerda, valor à direita (algarismos tabulares). */
function Row({
  label,
  hint,
  value,
  items,
  itemsLabel,
  total,
  moreLink,
}: {
  label: string;
  hint?: string;
  value: ReactNode;
  /** Itens que a linha abre (botão "ver os N"). A API manda no máximo 100. */
  items?: readonly Item[];
  itemsLabel?: string;
  /** Quantos itens existem de verdade (`count` da API; pode passar dos que vieram). */
  total?: number;
  /** Mês para "Ver todos em Lançamentos" (só lançamentos; recorrentes não têm essa lista). */
  moreLink?: { month: string };
}) {
  const listId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const expandable = items !== undefined && items.length > 0;
  const missing = expandable && total !== undefined ? total - items.length : 0;
  return (
    <li className="py-2.5 hairline-b last:border-b-0">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-body text-text">{label}</p>
          {hint ? (
            // Os nomes podem ter até 200 caracteres: duas linhas no máximo (a lista completa
            // abre logo abaixo; no computador o texto inteiro fica no `title`).
            <p
              title={hint}
              className="line-clamp-2 text-body-sm text-pretty break-words text-text-subtle"
            >
              {hint}
            </p>
          ) : null}
          {expandable ? (
            <button
              ref={toggleRef}
              type="button"
              aria-expanded={open}
              aria-controls={listId}
              onClick={() => {
                setOpen((o) => !o);
              }}
              className={cn(toggleClass, 'mt-1')}
            >
              {open ? 'Esconder' : (itemsLabel ?? 'Ver os itens')}
              <ChevronDown
                aria-hidden="true"
                className={cn('size-(--size-icon-sm) transition-fast', open && 'rotate-180')}
              />
            </button>
          ) : null}
        </div>
        <div className="shrink-0 text-right text-body font-medium whitespace-nowrap tabular-nums">
          {value}
        </div>
      </div>
      {expandable ? (
        // Sempre montada: abre e fecha com altura + opacidade (`data-collapse`, globals.css);
        // fechada fica `visibility: hidden` (fora do foco e do leitor de tela).
        <div id={listId} data-collapse="" data-open={open ? '' : undefined}>
          <div>
            <ul className="flex flex-col gap-1 pt-2 pl-3">
              {items.map((i) => (
                <li key={i.key} className="flex items-start gap-3 text-body-sm">
                  <span className="w-11 shrink-0 text-text-subtle tabular-nums">
                    {formatDateNumeric(i.date)}
                  </span>
                  <span
                    className="line-clamp-2 min-w-0 flex-1 break-words text-text"
                    title={i.label}
                  >
                    {i.label}
                  </span>
                  <MoneyText
                    cents={i.cents}
                    sign="always"
                    tone="semantic"
                    className="shrink-0 whitespace-nowrap"
                  />
                </li>
              ))}
            </ul>
            {missing > 0 ? (
              <p className="pt-2 pl-3 text-body-sm text-pretty text-text-subtle">
                E mais {plural(missing, 'item', 'itens')}: a lista mostra os {items.length}{' '}
                primeiros.
                {moreLink ? (
                  <>
                    {' '}
                    <Link
                      to="/lancamentos"
                      search={{ mes: moreLink.month }}
                      className={inlineLinkClass}
                    >
                      Ver todos em Lançamentos
                    </Link>
                  </>
                ) : null}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
      {expandable && open && items.length > LONG_LIST ? (
        <button
          type="button"
          aria-controls={listId}
          onClick={() => {
            setOpen(false);
            toggleRef.current?.focus({ preventScroll: true });
            toggleRef.current?.scrollIntoView({ block: 'nearest' });
          }}
          className={cn(toggleClass, 'mt-2 ml-3')}
        >
          Esconder a lista
          <ChevronDown aria-hidden="true" className="size-(--size-icon-sm) rotate-180" />
        </button>
      ) : null}
    </li>
  );
}

/**
 * Bloco de tempo da conta ("Já aconteceu" com fio cheio, "Ainda vai acontecer" com fio
 * tracejado): título escrito + o traço, nunca só o traço.
 */
function TimeGroup({
  kind,
  title,
  period,
  children,
}: {
  kind: 'happened' | 'upcoming';
  title: string;
  period: string;
  children: ReactNode;
}) {
  return (
    // Nome do grupo escrito por inteiro (o leitor de tela juntaria "aconteceu·1 a 8").
    <div role="group" aria-label={`${title} · ${period}`} className="flex flex-col gap-1">
      <h3 className="flex items-center gap-2 text-overline text-text-subtle uppercase">
        <span
          aria-hidden="true"
          className={cn(
            'inline-block w-4 border-t-(length:--size-rule-width) border-text',
            kind === 'upcoming' && 'border-dashed',
          )}
        />
        <span>
          {title}
          <span className="normal-case tracking-normal"> · {period}</span>
        </span>
      </h3>
      <ul
        className={cn(
          'border-l-(length:--size-rule-width) border-rule pl-3',
          kind === 'upcoming' && 'border-dashed',
        )}
      >
        {children}
      </ul>
    </div>
  );
}

/** "Veio de novembro" / "Ponto de partida" / "Início" (de onde veio o saldo do começo do mês). */
function carryRow(current: Current, startingPoint: StartingPoint) {
  const previous = formatMonthName(addMonths(current.month, -1));
  if (current.carryInSource === 'starting_point' && startingPoint) {
    const owed = startingPoint.amountCents < 0;
    return {
      label: 'Ponto de partida',
      hint: `você ${owed ? 'devia' : 'tinha'} ${formatMoney(Math.abs(startingPoint.amountCents))} no fim de ${formatDateNumeric(startingPoint.date, true)}`,
    };
  }
  if (current.carryInSource === 'none') {
    return { label: 'Começo', hint: 'seu primeiro lançamento é deste mês' };
  }
  return { label: `Veio de ${previous}`, hint: 'saldo do fim do mês anterior' };
}

export interface MonthAccountProps {
  today: string;
  current: Current;
  startingPoint: StartingPoint;
  className?: string;
}

/**
 * "A conta de <mês>" (opção R1): veio → já aconteceu → hoje → ainda vai acontecer → fim do mês,
 * na ordem em que as coisas acontecem. As linhas do que ainda vai acontecer abrem a lista dos
 * itens. Todos os totais vêm da API; aqui só se escolhe o texto.
 */
export function MonthAccount({ today, current, startingPoint, className }: MonthAccountProps) {
  const monthName = formatMonthName(current.month);
  const { happened, upcoming } = current;
  const carry = carryRow(current, startingPoint);
  const lastDay = monthRange(current.month).to;

  const incomeItems: Item[] = upcoming.futureIncome.items.map((t) => ({
    key: t.id,
    date: t.occurredOn,
    label: t.description,
    cents: t.amountCents,
  }));
  const expenseItems: Item[] = upcoming.futureExpenses.items.map((t) => ({
    key: t.id,
    date: t.occurredOn,
    label: t.description,
    cents: -t.amountCents,
  }));
  const recurringItems: Item[] = upcoming.recurring.items.map((r) => ({
    key: `${r.recurringId}-${r.chargeOn}`,
    date: r.chargeOn,
    label: r.description,
    cents: -r.amountCents,
  }));
  const nothingUpcoming =
    upcoming.futureIncome.count === 0 &&
    upcoming.futureExpenses.count === 0 &&
    upcoming.recurring.count === 0;
  const recurringNote =
    happened.recurringExpenseCount > 0
      ? `, ${happened.recurringExpenseCount === 1 ? '1 deles recorrente' : `${String(happened.recurringExpenseCount)} deles recorrentes`}`
      : '';

  return (
    <SectionBlock
      title={`A conta de ${monthName}`}
      subtitle="Do saldo que veio até o fim do mês"
      className={className}
    >
      <ul>
        <Row
          label={carry.label}
          hint={carry.hint}
          value={<BalanceText cents={current.carryInCents} />}
        />
      </ul>

      {happened.period ? (
        <TimeGroup kind="happened" title="Já aconteceu" period={periodText(happened.period)}>
          <Row
            label="Receitas lançadas"
            hint={plural(happened.incomeCount, 'lançamento', 'lançamentos')}
            value={<MoneyText cents={happened.incomeCents} sign="always" tone="semantic" />}
          />
          <Row
            label="Gastos lançados"
            hint={`${plural(happened.expenseCount, 'lançamento', 'lançamentos')}${recurringNote}`}
            value={<MoneyText cents={-happened.expenseCents} sign="always" tone="semantic" />}
          />
        </TimeGroup>
      ) : null}

      <div
        data-testid="today-row"
        className="flex items-center justify-between gap-4 rounded-sm bg-surface-sunken px-3 py-2.5 dark:bg-surface-raised"
      >
        <p className="text-body font-semibold text-text">Hoje, {dayMonthText(today)}</p>
        <BalanceText cents={current.todayBalanceCents} className="text-body font-semibold" />
      </div>

      {upcoming.period ? (
        <TimeGroup kind="upcoming" title="Ainda vai acontecer" period={periodText(upcoming.period)}>
          {nothingUpcoming ? (
            <li className="py-2.5 text-body-sm text-text-subtle">
              Nada lançado para depois de hoje neste mês.
            </li>
          ) : null}
          {upcoming.futureIncome.count > 0 ? (
            <Row
              label="Receitas com data marcada"
              hint={itemsLine(
                incomeItems.map((i) => ({ label: i.label, date: i.date })),
                upcoming.futureIncome.count,
              )}
              value={
                <MoneyText cents={upcoming.futureIncome.totalCents} sign="always" tone="semantic" />
              }
              items={incomeItems}
              total={upcoming.futureIncome.count}
              moreLink={{ month: current.month }}
              itemsLabel={`Ver ${plural(upcoming.futureIncome.count, 'receita', 'receitas')}`}
            />
          ) : null}
          {upcoming.recurring.count > 0 ? (
            <Row
              label="Recorrentes que o app ainda vai lançar"
              hint={itemsLine(
                recurringItems.map((i) => ({ label: i.label, date: i.date })),
                upcoming.recurring.count,
              )}
              value={
                <MoneyText cents={-upcoming.recurring.totalCents} sign="always" tone="semantic" />
              }
              items={recurringItems}
              total={upcoming.recurring.count}
              itemsLabel={`Ver ${plural(upcoming.recurring.count, 'recorrente', 'recorrentes')}`}
            />
          ) : null}
          {upcoming.futureExpenses.count > 0 ? (
            <Row
              label="Parcelas e outros gastos com data marcada"
              hint={itemsLine(
                expenseItems.map((i) => ({ label: i.label, date: i.date })),
                upcoming.futureExpenses.count,
              )}
              value={
                <MoneyText
                  cents={-upcoming.futureExpenses.totalCents}
                  sign="always"
                  tone="semantic"
                />
              }
              items={expenseItems}
              total={upcoming.futureExpenses.count}
              moreLink={{ month: current.month }}
              itemsLabel={`Ver ${plural(upcoming.futureExpenses.count, 'gasto', 'gastos')}`}
            />
          ) : null}
        </TimeGroup>
      ) : null}

      <div
        data-testid="closing-row"
        // Valor de milhão no celular: o rótulo fica numa linha e o valor desce, à direita.
        className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rule-t pt-3"
      >
        <p className="text-body font-semibold text-text">
          Saldo previsto em {dayMonthText(lastDay)}
        </p>
        <BalanceText
          cents={current.closingCents}
          className="ml-auto text-stat whitespace-nowrap opsz-kpi"
        />
      </div>
    </SectionBlock>
  );
}
