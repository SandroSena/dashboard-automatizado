import type { BalanceStatusDto } from '@repo/shared';
import { Info } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { MoneyText } from '@/components/ui/money-text';
import {
  addMonths,
  formatDateNumeric,
  formatMoney,
  formatMonthName,
  monthRange,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import { capitalize, dayMonthText, itemsLine, kpiFontSize, plural, resultHint } from '../lib/text';
import { AccountRow, type AccountItem } from './account-row';
import { BalanceText } from './balance-text';
import { LowestNote } from './lowest-note';

type Status = BalanceStatusDto;
type Current = NonNullable<Status['current']>;
type Next = NonNullable<Status['next']>;

/**
 * Status financeiro, layout A + N2 (revisão de 2026-11-29 do ADR 0028): o mês corrente e o
 * próximo em dois cartões iguais, com as mesmas linhas na mesma ordem. No computador os dois
 * dividem a grade de linhas (`subgrid`): cabeçalho, par do topo, notas, título da conta e as
 * seis linhas da conta ficam na mesma altura nos dois lados, mesmo quando um texto quebra. No
 * celular (e abaixo de 1024px) cada cartão é uma coluna e eles se empilham, o corrente primeiro.
 * Tudo vem pronto da API; aqui só se escolhe o texto.
 */

/** Origem do saldo = ponto de partida (a frase muda de forma). */
const POINT = 'ponto';

/**
 * Linhas que cada cartão ocupa: cabeçalho, par, notas, título da conta + as 6 da conta (7 com a
 * linha das receitas recorrentes). Classes literais para o Tailwind encontrá-las.
 */
const CARD_ROW_SPAN = { base: 'desktop:row-span-10', withIncome: 'desktop:row-span-11' };
const ACCOUNT_ROW_SPAN = { base: 'desktop:row-span-6', withIncome: 'desktop:row-span-7' };

interface Carry {
  label: string;
  hint: string;
}

/** Fluxo do mês (receita +, gasto −): sinal sempre, menos no zero ("R$ 0,00"). */
function Flow({ cents, className }: { cents: number; className?: string }) {
  return (
    <MoneyText
      cents={cents}
      sign={cents === 0 ? 'auto' : 'always'}
      tone="semantic"
      className={className}
    />
  );
}

/** Aviso calmo (não é erro): ícone de informação + texto cinza. */
function Notice({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <p
      data-testid={testId}
      className="flex max-w-prose items-start gap-1.5 text-body-sm text-pretty text-text-subtle"
    >
      <Info aria-hidden="true" className="mt-0.5 size-(--size-icon-sm) shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/**
 * A frase do "sobra, mas termina negativo" — **só** quando o resultado do mês e o fim têm sinais
 * diferentes (N2). `origin` diz de onde veio o saldo que vira o sinal.
 */
function MismatchNote({
  month,
  resultCents,
  closingCents,
  carryInCents,
  origin,
}: {
  month: string;
  resultCents: number;
  closingCents: number;
  carryInCents: number;
  /** "que vêm de novembro" / "que vieram de outubro" / `POINT` (ponto de partida). */
  origin: string;
}) {
  const sobra = resultCents > 0 && closingCents < 0;
  const falta = resultCents < 0 && closingCents > 0;
  if (!sobra && !falta) return null;
  const name = formatMonthName(month);
  const carry = <BalanceText cents={carryInCents} className="font-semibold" />;
  // "dos −R$ 6.395,53 que vêm de novembro" ou "do ponto de partida (−R$ 1.850,00)".
  const cause =
    origin === POINT ? (
      <>
        {sobra ? 'do' : 'ao'} ponto de partida ({carry})
      </>
    ) : (
      <>
        {sobra ? 'dos' : 'aos'} {carry} {origin}
      </>
    );
  return (
    <p
      data-testid="mismatch-note"
      className="flex max-w-prose items-start gap-1.5 text-body-sm text-pretty text-text tabular-nums"
    >
      <Info aria-hidden="true" className="mt-0.5 size-(--size-icon-sm) shrink-0 text-text-subtle" />
      {sobra ? (
        <span>
          {capitalize(name)}{' '}
          <strong className="font-semibold">
            sobra <MoneyText cents={resultCents} />
          </strong>
          , mas ainda termina negativo por causa {cause}.
        </span>
      ) : (
        <span>
          Em {name}{' '}
          <strong className="font-semibold">
            falta <MoneyText cents={-resultCents} />
          </strong>
          , mas ainda termina positivo graças {cause}.
        </span>
      )}
    </p>
  );
}

/** Uma metade do par do topo: rótulo, número em tamanho KPI (cabe sempre) e apoio. */
function PairItem({
  label,
  value,
  fontSize,
  hint,
  testId,
  className,
}: {
  label: string;
  value: ReactNode;
  fontSize: string;
  hint: string;
  testId: string;
  className?: string;
}) {
  return (
    <div data-testid={testId} className={cn('@container flex min-w-0 flex-col gap-1', className)}>
      <dt className="text-overline text-text-subtle uppercase">{label}</dt>
      <dd className="text-kpi opsz-kpi" style={{ fontSize }}>
        {value}
      </dd>
      <dd className="text-body-sm text-text-subtle">{hint}</dd>
    </div>
  );
}

interface MonthCardProps {
  kind: 'current' | 'next';
  month: string;
  resultCents: number;
  carryInCents: number;
  closingCents: number;
  /** O mês não tem lançamento nem recorrente ("nada lançado ainda"). */
  nothing: boolean;
  closingHint: string;
  carry: Carry;
  /** Entre o par e a conta: hoje, avisos, frase, ponto mais baixo. */
  notes: ReactNode;
  /**
   * As linhas de fluxo: receitas, (receitas recorrentes), gastos lançados e recorrentes. As três
   * fixas sempre aparecem; a das receitas recorrentes, nos dois cartões ou em nenhum.
   */
  flowRows: ReactNode;
  /** Há a linha "Receitas recorrentes a entrar" (os dois cartões dividem as mesmas linhas). */
  withRecurringIncome: boolean;
}

/** O cartão comum aos dois meses: cabeçalho, par Resultado + Fim, notas e a conta. */
function MonthCard({
  kind,
  month,
  resultCents,
  carryInCents,
  closingCents,
  nothing,
  closingHint,
  carry,
  notes,
  flowRows,
  withRecurringIncome,
}: MonthCardProps) {
  const span = withRecurringIncome ? 'withIncome' : 'base';
  const titleId = useId();
  const badgeId = useId();
  const name = formatMonthName(month);
  const next = kind === 'next';
  const hint = resultHint(resultCents, nothing);
  return (
    <section
      aria-labelledby={`${titleId} ${badgeId}`}
      data-testid={`month-card-${kind}`}
      className={cn(
        'flex min-w-0 flex-col desktop:grid desktop:grid-rows-subgrid',
        CARD_ROW_SPAN[span],
      )}
    >
      {/* Fio cheio (em andamento) × tracejado (próximo) e o estado escrito: nunca só o traço. */}
      <header
        className={cn(
          'flex flex-wrap items-center gap-x-3 gap-y-1 pt-3.5',
          next ? 'border-t-(length:--size-rule-width) border-dashed border-rule' : 'rule-t',
        )}
      >
        <h2 id={titleId} className="font-display text-title opsz-display text-text">
          {capitalize(name)}
        </h2>
        <Badge
          id={badgeId}
          className={cn(
            next &&
              'border-(length:--size-hairline-width) border-dashed border-text-subtle bg-transparent dark:bg-transparent',
          )}
        >
          {next ? 'Próximo mês' : 'Em andamento'}
        </Badge>
      </header>

      {/* Par do topo: lado a lado quando o cartão é largo; um embaixo do outro no estreito. */}
      <div className="@container pt-4">
        <dl className="grid grid-cols-1 @lg:grid-cols-2">
          <PairItem
            testId="pair-result"
            label={`Resultado de ${name}`}
            value={<Flow cents={resultCents} />}
            fontSize={kpiFontSize(resultCents, true)}
            hint={hint}
            className="pb-4 hairline-b @lg:border-b-0 @lg:pr-6 @lg:pb-0"
          />
          <PairItem
            testId="pair-closing"
            label={`Fim de ${name}`}
            value={<BalanceText cents={closingCents} />}
            fontSize={kpiFontSize(closingCents, false)}
            hint={closingHint}
            className="pt-4 @lg:border-l-(length:--size-hairline-width) @lg:border-border @lg:pt-0 @lg:pl-6"
          />
        </dl>
      </div>

      <div className="flex min-w-0 flex-col gap-2 pt-3">{notes}</div>

      <h3 className="pt-8 pb-2 hairline-b text-overline text-text-subtle uppercase">
        A conta de {name}
      </h3>
      <ul
        aria-label={`A conta de ${name}`}
        className={cn(
          'flex min-w-0 flex-col desktop:grid desktop:grid-rows-subgrid',
          ACCOUNT_ROW_SPAN[span],
        )}
      >
        {flowRows}
        <li
          data-testid="result-row"
          className="my-2 flex items-center justify-between gap-4 rounded-sm bg-surface-sunken px-3 py-2.5 dark:bg-surface-raised"
        >
          <div className="min-w-0 flex-1">
            <p className="text-body font-semibold text-text">
              <span aria-hidden="true">= </span>Resultado de {name}
            </p>
            <p className="text-body-sm text-text-subtle">{hint}</p>
          </div>
          <Flow cents={resultCents} className="shrink-0 text-stat opsz-kpi" />
        </li>
        <li data-testid="carry-row" className="flex items-start justify-between gap-4 py-2.5">
          <div className="min-w-0">
            <p className="text-body text-text">
              <span aria-hidden="true" className="text-text-subtle">
                ↳{' '}
              </span>
              {carry.label}
            </p>
            <p className="text-body-sm text-pretty text-text-subtle">{carry.hint}</p>
          </div>
          <BalanceText
            cents={carryInCents}
            className="shrink-0 text-body font-medium whitespace-nowrap"
          />
        </li>
        <li
          data-testid="closing-row"
          // Valor de milhão no celular: o rótulo fica numa linha e o valor desce, à direita.
          className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rule-t pt-3"
        >
          <p className="text-body font-semibold text-text">
            <span aria-hidden="true">= </span>Fim de {name}
          </p>
          <BalanceText
            cents={closingCents}
            className="ml-auto text-stat whitespace-nowrap opsz-kpi"
          />
        </li>
      </ul>
    </section>
  );
}

const toItems = (
  txs: readonly { id: string; occurredOn: string; description: string; amountCents: number }[],
  sign: 1 | -1,
): AccountItem[] =>
  txs.map((t) => ({
    key: t.id,
    date: t.occurredOn,
    label: t.description,
    cents: sign * t.amountCents,
  }));

const recurringItems = (
  rs: readonly {
    recurringId: string;
    chargeOn: string;
    description: string;
    amountCents: number;
  }[],
  sign: 1 | -1,
): AccountItem[] =>
  rs.map((r) => ({
    key: `${r.recurringId}-${r.chargeOn}`,
    date: r.chargeOn,
    label: r.description,
    cents: sign * r.amountCents,
  }));

const lineOf = (items: readonly AccountItem[], total: number) =>
  itemsLine(
    items.map((i) => ({ label: i.label, date: i.date })),
    total,
  );

/** "Recorrentes que ainda vão cair" (os dois cartões usam a mesma linha). */
function RecurringRow({
  group,
  emptyHint,
}: {
  group: Current['upcoming']['recurring'];
  emptyHint: string;
}) {
  const items = recurringItems(group.items, -1);
  return (
    <AccountRow
      label="Recorrentes que ainda vão cair"
      hint={
        group.count > 0
          ? `${plural(group.count, 'recorrente', 'recorrentes')} · ${lineOf(items, group.count)}`
          : emptyHint
      }
      value={<Flow cents={-group.totalCents} />}
      items={items}
      total={group.count}
      itemsLabel={`Ver ${plural(group.count, 'recorrente', 'recorrentes')}`}
    />
  );
}

/** "Receitas recorrentes a entrar" (ex.: salário fixo; só aparece quando há alguma). */
function RecurringIncomeRow({
  group,
  emptyHint,
}: {
  group: Current['upcoming']['recurringIncome'];
  emptyHint: string;
}) {
  const items = recurringItems(group.items, 1);
  return (
    <AccountRow
      label="Receitas recorrentes a entrar"
      hint={
        group.count > 0
          ? `${plural(group.count, 'recorrente', 'recorrentes')} · ${lineOf(items, group.count)}`
          : emptyHint
      }
      value={<Flow cents={group.totalCents} />}
      items={items}
      total={group.count}
      itemsLabel={`Ver ${plural(group.count, 'receita recorrente', 'receitas recorrentes')}`}
    />
  );
}

/** Algum dos dois meses tem receita recorrente a entrar (a linha vai para os dois cartões). */
export function hasRecurringIncome(current: Current, next: Next | null): boolean {
  return current.upcoming.recurringIncome.count > 0 || (next?.recurringIncome.count ?? 0) > 0;
}

/** De onde veio o saldo do começo do mês corrente. */
function currentCarry(
  current: Current,
  startingPoint: Status['startingPoint'],
  startsNext: boolean,
): { carry: Carry; closingHint: string; origin: string } {
  const previous = formatMonthName(addMonths(current.month, -1));
  if (current.carryInSource === 'starting_point' && startingPoint) {
    const owed = startingPoint.amountCents < 0;
    return {
      carry: {
        label: 'Ponto de partida',
        hint: `você ${owed ? 'devia' : 'tinha'} ${formatMoney(Math.abs(startingPoint.amountCents))} no fim de ${formatDateNumeric(startingPoint.date, true)}`,
      },
      closingHint: 'com o ponto de partida',
      origin: POINT,
    };
  }
  if (current.carryInSource === 'none') {
    const nextName = formatMonthName(addMonths(current.month, 1));
    return {
      carry: {
        label: 'Começo',
        hint: startsNext
          ? `seus lançamentos começam em ${nextName}`
          : 'seu primeiro lançamento é deste mês',
      },
      closingHint: 'sem saldo anterior',
      origin: '',
    };
  }
  return {
    carry: { label: `Veio de ${previous}`, hint: `fim de ${previous}` },
    closingHint: `com o que veio de ${previous}`,
    origin: `que vieram de ${previous}`,
  };
}

export interface CurrentMonthCardProps {
  status: Status;
  current: Current;
  /** Tudo começa no próximo mês: o corrente aparece zerado (sem hoje nem ponto mais baixo). */
  startsNext: boolean;
  /** Mostra a linha "Receitas recorrentes a entrar" (`hasRecurringIncome`). */
  withRecurringIncome: boolean;
}

/** Mês corrente: o par, "Hoje", avisos, o ponto mais baixo e a conta do mês inteiro. */
export function CurrentMonthCard({
  status,
  current,
  startsNext,
  withRecurringIncome,
}: CurrentMonthCardProps) {
  const { today, startingPoint, countedFrom } = status;
  const { happened, upcoming } = current;
  const name = formatMonthName(current.month);
  const { carry, closingHint, origin } = currentCarry(current, startingPoint, startsNext);
  const { income, expenses } = current;
  const nothing =
    income.count === 0 &&
    expenses.count === 0 &&
    upcoming.recurring.count === 0 &&
    upcoming.recurringIncome.count === 0;

  // Listas do mês inteiro (as que já entraram e as com data marcada), prontas da API.
  const incomeItems = toItems(income.items, 1);
  const expenseItems = toItems(expenses.items, -1);
  // "1 lançamento até hoje, 1 deles recorrente" soa estranho: quando todos são recorrentes, diz isso.
  const { recurringExpenseCount } = happened;
  const expenseCount = expenses.count;
  const recurringNote =
    recurringExpenseCount === 0
      ? ''
      : recurringExpenseCount === expenseCount
        ? expenseCount === 1
          ? ', recorrente'
          : ', todos recorrentes'
        : `, ${recurringExpenseCount === 1 ? '1 deles recorrente' : `${String(recurringExpenseCount)} deles recorrentes`}`;

  const notes = startsNext ? (
    <Notice testId="starts-next-note">
      Seus lançamentos começam em{' '}
      {countedFrom ? dayMonthText(countedFrom) : formatMonthName(addMonths(current.month, 1))}:{' '}
      {name} fica zerado.
    </Notice>
  ) : (
    <>
      <MismatchNote
        month={current.month}
        resultCents={current.monthResultCents}
        closingCents={current.closingCents}
        carryInCents={current.carryInCents}
        origin={origin}
      />
      {current.hasIncome ? null : (
        <Notice testId="no-income-note">Nenhuma receita lançada em {name} ainda.</Notice>
      )}
      <p data-testid="today-line" className="text-body text-text-subtle tabular-nums">
        Hoje, {dayMonthText(today)}:{' '}
        <BalanceText cents={current.todayBalanceCents} className="font-semibold text-text" />
      </p>
      <LowestNote today={today} current={current} />
    </>
  );

  return (
    <MonthCard
      kind="current"
      month={current.month}
      resultCents={current.monthResultCents}
      carryInCents={current.carryInCents}
      closingCents={current.closingCents}
      nothing={nothing}
      closingHint={closingHint}
      carry={carry}
      notes={notes}
      withRecurringIncome={withRecurringIncome}
      flowRows={
        <>
          <AccountRow
            label="Receitas lançadas"
            hint={
              income.count > 0
                ? `${plural(income.count, 'lançamento', 'lançamentos')} · ${lineOf(incomeItems, income.count)}`
                : 'nenhuma lançada'
            }
            // Só as lançadas: as receitas recorrentes a entrar têm a linha delas.
            value={<Flow cents={current.launchedIncomeCents} />}
            items={incomeItems}
            total={income.count}
            moreLink={{ month: current.month }}
            itemsLabel={`Ver ${plural(income.count, 'receita', 'receitas')}`}
          />
          {withRecurringIncome ? (
            <RecurringIncomeRow
              group={upcoming.recurringIncome}
              emptyHint="nenhuma a entrar neste mês"
            />
          ) : null}
          <AccountRow
            label="Gastos lançados"
            hint={
              expenses.count > 0
                ? `${plural(expenses.count, 'lançamento', 'lançamentos')}${recurringNote}`
                : 'nenhum lançado'
            }
            value={<Flow cents={-current.launchedExpenseCents} />}
            items={expenseItems}
            total={expenses.count}
            moreLink={{ month: current.month }}
            itemsLabel={`Ver ${plural(expenses.count, 'gasto', 'gastos')}`}
          />
          <RecurringRow group={upcoming.recurring} emptyHint="nenhum a cair neste mês" />
        </>
      }
    />
  );
}

export interface NextMonthCardProps {
  current: Current;
  next: Next;
  /** Mostra a linha "Receitas recorrentes a entrar" (`hasRecurringIncome`). */
  withRecurringIncome: boolean;
}

/** Próximo mês: só a conta (sem hoje, gráfico nem ponto mais baixo). */
export function NextMonthCard({ current, next, withRecurringIncome }: NextMonthCardProps) {
  const name = formatMonthName(next.month);
  const currentName = formatMonthName(current.month);
  const nothing =
    next.income.count === 0 &&
    next.expenses.count === 0 &&
    next.recurring.count === 0 &&
    next.recurringIncome.count === 0;
  const incomeItems = toItems(next.income.items, 1);
  const expenseItems = toItems(next.expenses.items, -1);
  const { from: firstDay, to: lastDay } = monthRange(next.month);
  const fullMonth = next.period.from === firstDay && next.period.to === lastDay;

  const notes = (
    <>
      <MismatchNote
        month={next.month}
        resultCents={next.monthResultCents}
        closingCents={next.closingCents}
        carryInCents={next.carryInCents}
        origin={`que vêm de ${currentName}`}
      />
      {nothing ? (
        <Notice testId="next-nothing-note">Nada lançado para {name} ainda.</Notice>
      ) : next.hasIncome ? null : (
        <Notice testId="no-income-note">
          Nenhuma receita lançada em {name} ainda. Por enquanto só aparecem os gastos.
        </Notice>
      )}
      {/* O período só aparece quando foge do mês inteiro ("Começa em 1º de dezembro" é óbvio). */}
      <p className="text-body-sm text-pretty text-text-subtle">
        {fullMonth
          ? `Soma só o que já tem data em ${name}`
          : `Começa em ${dayMonthText(next.period.from)}${next.period.to === lastDay ? '' : ` e vai até ${dayMonthText(next.period.to)}`} · soma só o que já tem data em ${name}`}
      </p>
    </>
  );

  return (
    <MonthCard
      kind="next"
      month={next.month}
      resultCents={next.monthResultCents}
      carryInCents={next.carryInCents}
      closingCents={next.closingCents}
      nothing={nothing}
      closingHint={`com o que veio de ${currentName}`}
      carry={{ label: `Veio de ${currentName}`, hint: `fim previsto de ${currentName}` }}
      notes={notes}
      withRecurringIncome={withRecurringIncome}
      flowRows={
        <>
          <AccountRow
            label="Receitas lançadas"
            hint={
              next.income.count > 0
                ? `${String(next.income.count)} com data em ${name} · ${lineOf(incomeItems, next.income.count)}`
                : `nenhuma com data em ${name}`
            }
            value={<Flow cents={next.launchedIncomeCents} />}
            items={incomeItems}
            total={next.income.count}
            moreLink={{ month: next.month }}
            itemsLabel={`Ver ${plural(next.income.count, 'receita', 'receitas')}`}
          />
          {withRecurringIncome ? (
            <RecurringIncomeRow group={next.recurringIncome} emptyHint={`nenhuma em ${name}`} />
          ) : null}
          <AccountRow
            label="Gastos lançados"
            hint={
              next.expenses.count > 0
                ? `${String(next.expenses.count)} com data em ${name} · ${lineOf(expenseItems, next.expenses.count)}`
                : `nenhum com data em ${name}`
            }
            value={<Flow cents={-next.launchedExpenseCents} />}
            items={expenseItems}
            total={next.expenses.count}
            moreLink={{ month: next.month }}
            itemsLabel={`Ver ${plural(next.expenses.count, 'gasto', 'gastos')}`}
          />
          <RecurringRow group={next.recurring} emptyHint={`nenhum em ${name}`} />
        </>
      }
    />
  );
}
