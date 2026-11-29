import type { DailyBreakdownDto, TransactionDto, WidgetSize } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ChevronRight, Plus, RotateCw } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ChartFrame, type ChartLegendItem } from '@/components/charts/chart-frame';
import { seriesColor } from '@/components/charts/chart-theme';
import { DaysCalendar, DaysLegend } from '@/components/charts/days-calendar';
import { MonthPaceChart, PREVIOUS_MONTH_COLOR } from '@/components/charts/month-pace-chart';
import {
  INCOME_EXPENSE_SERIES,
  WeeksChart,
  type WeekSeries,
} from '@/components/charts/weeks-chart';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { DeltaText, deltaDirection } from '@/components/ui/kpi-stat';
import { MoneyText } from '@/components/ui/money-text';
import { SectionBlock } from '@/components/ui/section-header';
import { Skeleton, LoadingStatus } from '@/components/ui/skeleton';
import {
  dailyQueryOptions,
  spendingByCategoryQueryOptions,
  topExpensesQueryOptions,
} from '@/lib/api/dashboard-month';
import type { FinanceContext } from '@/lib/finance-context';
import {
  addMonths,
  formatDateShort,
  formatDayRange,
  formatChangeAsTimes,
  formatMoney,
  formatMonthAxis,
  formatMonthName,
  formatPercent,
} from '@/lib/format';
import { openLaunch } from '@/stores/launch-store';
import { DayTransactionsDialog } from './day-transactions-dialog';

/**
 * Blocos do "mês em foco" (Fase 7, opção A, ADR 0025), iguais no painel pessoal e no do casal —
 * muda só o texto (`variant`) e o contexto das consultas. Tudo que é número vem da API
 * (`/dashboard/daily`, `top-expenses`, `spending-by-category`); aqui só formata e desenha.
 * Privacidade: no casal, as consultas usam só o contexto do casal.
 */

export type MonthVariant = 'personal' | 'household';

const cap = (s: string) => s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1);
const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

function LaunchButton({
  variant,
  label = 'Lançar o primeiro gasto',
}: {
  variant: MonthVariant;
  label?: string;
}) {
  return (
    <Button
      icon={<Plus aria-hidden="true" />}
      onClick={() => {
        openLaunch({ type: 'expense', scope: variant === 'household' ? 'couple' : 'personal' });
      }}
    >
      {label}
    </Button>
  );
}

function RetryAlert({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 py-6">
      <p className="text-body text-text">{message}</p>
      <Button
        variant="secondary"
        size="sm"
        icon={<RotateCw aria-hidden="true" />}
        onClick={onRetry}
      >
        Tentar de novo
      </Button>
    </div>
  );
}

/** Estado vazio comum aos blocos do mês (sem nenhum gasto contado). */
function emptyOf(d: DailyBreakdownDto | undefined, month: string, variant: MonthVariant) {
  const name = formatMonthName(month);
  const who = variant === 'household' ? 'do casal ' : '';
  if (d?.monthStatus === 'future') {
    return {
      title: `Nada lançado ${who}em ${name} ainda`,
      description: 'Parcelas e lançamentos com data neste mês aparecem aqui.',
    };
  }
  return {
    title:
      d?.monthStatus === 'current'
        ? `Nenhum gasto ${who}em ${name} até agora`
        : `Nenhum gasto ${who}em ${name}`,
    description: 'Assim que houver gastos, o mês aparece aqui dia a dia.',
    action: <LaunchButton variant={variant} />,
  };
}

/** "A estimativa aparece a partir do dia 5." (antes disso a API não estima). */
function estimateLaterText(d: DailyBreakdownDto): string | null {
  if (d.projection || !d.projectionAvailableFrom) return null;
  return `A estimativa aparece a partir do dia ${String(Number(d.projectionAvailableFrom.slice(8)))}.`;
}

const dayOf = (iso: string) => Number(iso.slice(8));

// ─── Ritmo do mês ───────────────────────────────────────────────────────────────────────

export interface MonthPaceBlockProps {
  ctx: FinanceContext;
  month: string;
  variant: MonthVariant;
  size: WidgetSize;
  /** Mostra o mês anterior pontilhado (só quando ele tem lançamento — não no 1º mês). */
  compare: boolean;
}

/** Ritmo do mês / do casal: gasto somado dia a dia + estimativa + o que entrou. */
export function MonthPaceBlock({ ctx, month, variant, size, compare }: MonthPaceBlockProps) {
  const q = useQuery(dailyQueryOptions(ctx, month));
  const d = q.data;
  const prevMonth = addMonths(month, -1);
  const wantsPrevious = compare && d !== undefined && d.monthStatus !== 'future';
  const prev = useQuery({ ...dailyQueryOptions(ctx, prevMonth), enabled: wantsPrevious });
  const p = wantsPrevious && prev.data && prev.data.expenseCents > 0 ? prev.data : undefined;
  const household = variant === 'household';
  const name = formatMonthName(month);
  const small = size === 'sm';
  const current = d?.monthStatus === 'current';
  const future = d?.monthStatus === 'future';
  const income = !household && d && d.incomeCents > 0 ? d.incomeCents : null;
  const avg = d?.averageDailyExpenseCents ?? null;
  const later = d ? estimateLaterText(d) : null;
  const prevLabel = `${cap(formatMonthName(prevMonth))}, para comparar`;
  const prevSameDay =
    p && d
      ? p.days.find((x) => dayOf(x.date) === Math.min(d.elapsedDays, p.daysInMonth))
      : undefined;

  const subtitle = !d
    ? cap(name)
    : small
      ? 'Somado dia a dia'
      : future
        ? `Já lançado em ${name}, somado dia a dia`
        : current
          ? household
            ? 'Quanto o casal já gastou, somado dia a dia'
            : d.projection
              ? `Quanto já saiu, somado dia a dia, e onde deve chegar no dia ${String(d.daysInMonth)}`
              : 'Quanto já saiu, somado dia a dia'
          : household
            ? `Quanto o casal gastou em ${name}, somado dia a dia`
            : `Quanto saiu em ${name}, somado dia a dia`;

  const legend: ChartLegendItem[] = [
    future
      ? { label: 'Gasto já lançado (mês futuro)', color: seriesColor.expense, shape: 'dashed' }
      : {
          label: household ? 'Gasto do casal, somado dia a dia' : 'Gasto somado dia a dia',
          color: seriesColor.expense,
          shape: 'line',
        },
    ...(d?.projection && avg !== null
      ? [
          {
            label: `Estimativa (se seguir no ritmo de ${formatMoney(avg)} por dia)`,
            color: seriesColor.expense,
            shape: 'dashed' as const,
          },
        ]
      : []),
    ...(income !== null
      ? [{ label: 'O que entrou', color: seriesColor.income, shape: 'line' as const }]
      : []),
    ...(p ? [{ label: prevLabel, color: PREVIOUS_MONTH_COLOR, shape: 'dotted' as const }] : []),
  ];

  const summary = d
    ? [
        future
          ? `Já lançado em ${name}: ${formatMoney(d.expenseCents)}.`
          : current
            ? `Gasto de ${formatMoney(d.expenseCents)} até o dia ${String(d.elapsedDays)}.`
            : `Gasto de ${formatMoney(d.expenseCents)} em ${name}.`,
        d.projection
          ? `Estimativa de ${formatMoney(d.projection.expenseCents)} no dia ${String(d.daysInMonth)}, se seguir no ritmo de ${formatMoney(avg ?? 0)} por dia (é estimativa, não total).`
          : (later ?? ''),
        income !== null ? `Entrou ${formatMoney(income)}.` : '',
        p && prevSameDay
          ? `Em ${formatMonthName(prevMonth)}, até o mesmo dia: ${formatMoney(prevSameDay.cumulativeExpenseCents)}.`
          : '',
      ]
        .filter(Boolean)
        .join(' ')
    : `Gasto somado dia a dia em ${name}.`;

  const rows = d ? d.days.filter((x) => x.expenseCents > 0) : [];
  return (
    <ChartFrame
      title={household ? 'Ritmo do casal' : 'Ritmo do mês'}
      subtitle={subtitle}
      summary={summary}
      legend={legend}
      legendPlacement="top"
      state={
        q.isPending ? 'loading' : q.isError ? 'error' : d?.expenseCents === 0 ? 'empty' : 'ready'
      }
      onRetry={() => void q.refetch()}
      empty={emptyOf(d, month, variant)}
      table={
        d ? (
          <DataTable
            caption={`Gasto somado dia a dia em ${name}`}
            captionHidden
            rows={[
              ...rows.map((x) => ({
                id: x.date,
                label: formatDateShort(x.date),
                day: x.expenseCents,
                total: x.cumulativeExpenseCents,
              })),
              ...(d.projection
                ? [
                    {
                      id: 'estimativa',
                      label: `${String(d.daysInMonth)} ${formatMonthAxis(month).slice(0, 3)} (estimativa)`,
                      day: null,
                      total: d.projection.expenseCents,
                    },
                  ]
                : []),
            ]}
            getRowId={(r) => r.id}
            columns={[
              { id: 'date', header: 'Dia', cell: (r) => r.label, mobile: 'primary' },
              {
                id: 'day',
                header: 'Gasto no dia',
                align: 'right',
                cell: (r) => (r.day === null ? '—' : <MoneyText cents={r.day} />),
                mobile: 'secondary',
              },
              {
                id: 'total',
                header: 'Somado',
                align: 'right',
                cell: (r) => <MoneyText cents={r.total} />,
                mobile: 'value',
              },
            ]}
          />
        ) : undefined
      }
      footer={
        later || d?.projection?.exceedsIncome ? (
          <>
            {later}
            {d?.projection?.exceedsIncome
              ? 'Nesse ritmo, o gasto passa do que entrou até agora.'
              : null}
          </>
        ) : undefined
      }
    >
      {d ? (
        <>
          <MonthPaceChart
            points={d.days.map((x) => ({
              day: dayOf(x.date),
              cumulativeCents: x.cumulativeExpenseCents,
              dayCents: x.expenseCents,
            }))}
            daysInMonth={d.daysInMonth}
            todayDay={current ? dayOf(d.today) : null}
            projectionCents={d.projection?.expenseCents ?? null}
            exceedsIncome={d.projection?.exceedsIncome ?? null}
            incomeCents={income}
            previous={
              p
                ? {
                    label: cap(formatMonthName(prevMonth)),
                    points: p.days.map((x) => ({
                      day: dayOf(x.date),
                      cumulativeCents: x.cumulativeExpenseCents,
                    })),
                  }
                : null
            }
            seriesLabel={household ? 'Gasto do casal' : 'Gasto'}
            monthShort={formatMonthAxis(month).slice(0, 3)}
            future={future}
          />
        </>
      ) : null}
    </ChartFrame>
  );
}

// ─── Dias do mês ────────────────────────────────────────────────────────────────────────

export interface MonthDaysBlockProps {
  ctx: FinanceContext;
  month: string;
  variant: MonthVariant;
  /** No casal: "você pagou" na lista do dia. */
  payerText?: (t: TransactionDto) => string | undefined;
}

/** Dias do mês / do casal: calendário com o valor de cada dia e a lista ao tocar. */
export function MonthDaysBlock({ ctx, month, variant, payerText }: MonthDaysBlockProps) {
  const q = useQuery(dailyQueryOptions(ctx, month));
  const [open, setOpen] = useState<string | null>(null);
  const d = q.data;
  const household = variant === 'household';
  const name = formatMonthName(month);
  const current = d?.monthStatus === 'current';
  const future = d?.monthStatus === 'future';
  const topDay = d?.topDay ?? null;
  const largest = topDay?.largestExpense ?? null;

  const zeroText =
    d && !future && d.zeroExpenseDays > 0
      ? `${plural(d.zeroExpenseDays, 'dia', 'dias')} sem gasto${current ? ' até hoje' : ' no mês'}.`
      : '';
  const sentence: ReactNode = topDay ? (
    <>
      O dia que mais pesou foi{' '}
      <strong className="font-semibold text-text">{formatDateShort(topDay.date)}</strong>:{' '}
      {formatMoney(topDay.expenseCents)}
      {largest ? ` (${largest.description})` : ''}. {zeroText}
    </>
  ) : (
    zeroText
  );

  return (
    <>
      <ChartFrame
        title={household ? 'Dias do casal' : 'Dias do mês'}
        subtitle={
          <>
            <span className="tablet:hidden">Toque num dia para ver os lançamentos</span>
            <span className="hidden tablet:inline">
              {household ? 'Quanto o casal gastou em cada dia' : 'Quanto saiu em cada dia'}
            </span>
          </>
        }
        summary={
          d
            ? `${cap(name)} dia a dia. ${
                topDay
                  ? `O dia que mais pesou foi ${formatDateShort(topDay.date)}: ${formatMoney(topDay.expenseCents)}${largest ? ` (${largest.description})` : ''}. `
                  : ''
              }${zeroText} Use as setas para andar pelos dias e Enter para ver os lançamentos.`
            : `Gasto por dia em ${name}.`
        }
        skeleton="calendar"
        state={
          q.isPending ? 'loading' : q.isError ? 'error' : d?.expenseCents === 0 ? 'empty' : 'ready'
        }
        onRetry={() => void q.refetch()}
        empty={emptyOf(d, month, variant)}
        footer={sentence || undefined}
        table={
          d ? (
            <DataTable
              caption={`Gasto por dia em ${name}`}
              captionHidden
              rows={d.days.filter((x) => x.expenseCents > 0)}
              getRowId={(x) => x.date}
              columns={[
                {
                  id: 'date',
                  header: 'Dia',
                  cell: (x) => formatDateShort(x.date),
                  mobile: 'primary',
                },
                {
                  id: 'count',
                  header: 'Lançamentos',
                  align: 'right',
                  cell: (x) => String(x.count),
                  mobile: 'secondary',
                },
                {
                  id: 'value',
                  header: 'Gasto',
                  align: 'right',
                  cell: (x) => <MoneyText cents={x.expenseCents} />,
                  mobile: 'value',
                },
              ]}
            />
          ) : undefined
        }
      >
        {d ? (
          <div className="flex flex-col gap-3">
            <DaysCalendar
              month={month}
              today={d.today}
              days={d.days}
              topDate={topDay?.date ?? null}
              future={future}
              onSelectDay={setOpen}
            />
            <DaysLegend
              notYetLabel={
                future
                  ? 'nada lançado'
                  : current && d.elapsedDays < d.daysInMonth
                    ? 'ainda não chegou'
                    : null
              }
              showNoSpend={!future}
            />
          </div>
        ) : null}
      </ChartFrame>
      <DayTransactionsDialog
        date={open}
        onClose={() => {
          setOpen(null);
        }}
        ctx={ctx}
        payerText={payerText}
      />
    </>
  );
}

// ─── Destaques ──────────────────────────────────────────────────────────────────────────

export interface MonthHighlightsBlockProps {
  ctx: FinanceContext;
  month: string;
  variant: MonthVariant;
  /** No casal: "você pagou" no maior gasto. */
  payerText?: (t: TransactionDto) => string | undefined;
}

interface Highlight {
  key: string;
  label: string;
  badge?: string;
  value: ReactNode;
  note: ReactNode;
  /** Abre o lançamento ou a lista filtrada (seta à direita). */
  action?: { kind: 'transaction'; id: string } | { kind: 'category'; id: string };
  actionLabel?: string;
}

/**
 * Variação da média por dia vs o **mês anterior inteiro** (P4, `daily.previousAverage`): o
 * mesmo `DeltaText` dos KPIs (gastar menos é bom), "· em N dias" e a média de lá. A fração e a
 * média vêm prontas da API; aqui só formata.
 */
function AverageChange({
  previous,
  days,
}: {
  previous: NonNullable<DailyBreakdownDto['previousAverage']>;
  days: string;
}) {
  const prevName = formatMonthName(previous.month);
  const prevAxis = formatMonthAxis(previous.month);
  const prevAvg = formatMoney(previous.averageDailyExpenseCents);
  // De +100% para cima (base pequena, ex.: "+860,7%"), "9,6 vezes a média de out/26" lê melhor
  // que o percentual (GOV.UK/Spectrum: número que a pessoa entende). Só formatação: a razão
  // vem pronta da API.
  const times = formatChangeAsTimes(previous.changeRatio);
  const delta = {
    value: previous.changeRatio,
    unit: 'percent' as const,
    comparison: times ? `a média de ${prevAxis}` : `vs ${prevAxis}`,
  };
  const dir = deltaDirection(delta);
  const srText = times
    ? `${times} a média de ${prevName}, ${prevAvg} por dia`
    : dir === 0
      ? `igual à média de ${prevName}, ${prevAvg} por dia`
      : `${formatPercent(Math.abs(previous.changeRatio))} ${dir === -1 ? 'a menos' : 'a mais'} que a média de ${prevName}, ${prevAvg} por dia`;
  return (
    <>
      <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
        <DeltaText delta={delta} goodWhen="down" srText={srText} label={times ?? undefined} />
        <span>
          <span aria-hidden="true">· </span>em {days}
        </span>
      </span>
      <span aria-hidden="true" className="block">
        {cap(prevName)} inteiro: {prevAvg} por dia
      </span>
    </>
  );
}

/** Destaques / do casal: estimativa, média por dia, maior gasto e categoria que mais pesou. */
export function MonthHighlightsBlock({
  ctx,
  month,
  variant,
  payerText,
}: MonthHighlightsBlockProps) {
  const daily = useQuery(dailyQueryOptions(ctx, month));
  const top = useQuery(topExpensesQueryOptions(ctx, month, 1));
  const categories = useQuery(spendingByCategoryQueryOptions(ctx, month));
  const navigate = useNavigate();
  const household = variant === 'household';
  const name = formatMonthName(month);
  const d = daily.data;
  const queries = [daily, top, categories];
  const pending = queries.some((x) => x.isPending);
  const failed = queries.find((x) => x.isError);

  const items: Highlight[] = [];
  if (d) {
    const avg = d.averageDailyExpenseCents;
    if (d.monthStatus === 'current') {
      const later = estimateLaterText(d);
      if (d.projection) {
        items.push({
          key: 'estimate',
          label: 'Fim do mês, se seguir assim',
          badge: 'estimativa',
          value: <MoneyText cents={d.projection.expenseCents} />,
          note: household
            ? `Média de ${formatMoney(avg ?? 0)} por dia no casal.`
            : `Ritmo de ${formatMoney(avg ?? 0)} por dia.${
                d.incomeCents > 0
                  ? d.projection.exceedsIncome
                    ? ' Nesse ritmo, passa do que entrou.'
                    : ' Fica abaixo do que entrou.'
                  : ''
              }`,
        });
      } else if (later) {
        items.push({
          key: 'estimate',
          label: 'Fim do mês, se seguir assim',
          badge: 'estimativa',
          value: (
            <>
              <span aria-hidden="true">—</span>
              <span className="sr-only">sem estimativa ainda</span>
            </>
          ),
          note: later,
        });
      }
    }
    // Casal: a linha só entra com a variação (P4) — sem ela, a média já está na estimativa.
    const pa = d.previousAverage;
    if (avg !== null && (!household || pa)) {
      items.push({
        key: 'average',
        label: 'Média por dia',
        value: <MoneyText cents={avg} />,
        note: pa ? (
          <AverageChange previous={pa} days={plural(d.elapsedDays, 'dia', 'dias')} />
        ) : (
          `Em ${plural(d.elapsedDays, 'dia', 'dias')} de ${name}.`
        ),
      });
    }
  }
  const biggest = top.data?.items[0];
  if (biggest) {
    const payer = payerText?.(biggest);
    items.push({
      key: 'biggest',
      label: household ? 'Maior despesa' : 'Maior gasto',
      value: <MoneyText cents={biggest.amountCents} />,
      note: `${biggest.description}, ${formatDateShort(biggest.occurredOn)}${payer ? ` · ${payer}` : ''}`,
      action: { kind: 'transaction', id: biggest.id },
      actionLabel: `Abrir ${biggest.description}`,
    });
  }
  const topCategory = categories.data?.items[0];
  if (topCategory) {
    items.push({
      key: 'category',
      label: 'Categoria que mais pesou',
      value: <span className="font-sans">{topCategory.category.name}</span>,
      note: `${formatMoney(topCategory.totalCents)} · ${formatPercent(topCategory.share)} ${household ? 'do casal' : 'dos gastos'}`,
      action: { kind: 'category', id: topCategory.category.id },
      actionLabel: `Ver lançamentos de ${topCategory.category.name} em ${name}`,
    });
  }

  const body = (h: Highlight) => (
    <>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="inline-flex flex-wrap items-center gap-2 text-body-sm text-text-subtle">
          {h.label}
          {h.badge ? <Badge>{h.badge}</Badge> : null}
        </span>
        <span className="text-kpi-sm text-text tabular-nums opsz-kpi">{h.value}</span>
        <span className="text-body-sm text-text-subtle">{h.note}</span>
      </span>
      {h.action ? (
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-subtle" />
      ) : null}
    </>
  );

  return (
    <SectionBlock
      title={household ? 'Destaques do casal' : 'Destaques'}
      subtitle={`O que vale notar em ${name}`}
    >
      {pending ? (
        <LoadingStatus label="Carregando destaques…" className="flex flex-col gap-4">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </LoadingStatus>
      ) : failed ? (
        <RetryAlert
          message="Não foi possível carregar os destaques."
          onRetry={() => {
            for (const x of queries) if (x.isError) void x.refetch();
          }}
        />
      ) : d?.expenseCents === 0 ? (
        <EmptyState {...emptyOf(d, month, variant)} />
      ) : (
        <ul className="flex flex-col">
          {items.map((h) => (
            <li key={h.key} className="hairline-b last:border-b-0">
              {h.action?.kind === 'transaction' ? (
                <button
                  type="button"
                  aria-label={`${h.label}: ${h.actionLabel ?? ''}`}
                  onClick={() => {
                    const id = h.action?.id;
                    void navigate({
                      to: '.',
                      resetScroll: false,
                      search: (prev) => ({ ...prev, lancamento: id }),
                    });
                  }}
                  className="focus-ring transition-fast flex w-full cursor-pointer items-center justify-between gap-3 py-3 text-left press-row hover:bg-interaction-hover"
                >
                  {body(h)}
                </button>
              ) : h.action?.kind === 'category' ? (
                <Link
                  to="/lancamentos"
                  search={{
                    mes: month,
                    categoria: h.action.id,
                    tipo: 'despesa',
                    ...(household ? { escopo: 'casal' as const } : {}),
                  }}
                  aria-label={`${h.label}: ${h.actionLabel ?? ''}`}
                  className="focus-ring transition-fast flex items-center justify-between gap-3 py-3 press-row hover:bg-interaction-hover"
                >
                  {body(h)}
                </Link>
              ) : (
                <div className="flex items-center justify-between gap-3 py-3">{body(h)}</div>
              )}
            </li>
          ))}
        </ul>
      )}
    </SectionBlock>
  );
}

// ─── Semanas do mês (1º mês) ─────────────────────────────────────────────────────────────

/** Tabela comum das semanas: semana (com "até hoje"/"ainda não chegou") + séries. */
function weeksTable(
  weeks: DailyBreakdownDto['weeks'],
  values: (index: number, key: string) => number,
  series: readonly WeekSeries[],
  caption: string,
) {
  return (
    <DataTable
      caption={caption}
      captionHidden
      rows={weeks}
      getRowId={(w) => String(w.index)}
      columns={[
        {
          id: 'week',
          header: 'Semana',
          cell: (w) =>
            `${formatDayRange(w.from, w.to)}${w.status === 'current' ? ' (até hoje)' : w.status === 'future' ? ' (ainda não chegou)' : ''}`,
          mobile: 'primary',
        },
        ...series.map((s, i) => ({
          id: s.key,
          header: s.label,
          align: 'right' as const,
          cell: (w: DailyBreakdownDto['weeks'][number]) =>
            w.status === 'future' && values(w.index, s.key) === 0 ? (
              '—'
            ) : (
              <MoneyText cents={values(w.index, s.key)} />
            ),
          mobile: i === series.length - 1 ? ('value' as const) : ('secondary' as const),
        })),
      ]}
    />
  );
}

export interface IncomeExpenseWeeksBlockProps {
  ctx: FinanceContext;
  month: string;
  /** "Semanas de novembro" (Evolução) ou "Fluxo de caixa" (com o subtítulo das semanas). */
  title: string;
  subtitle: string;
}

/**
 * Evolução e Fluxo de caixa no 1º mês (opção 1 da p. 11): entrou (+) e saiu (−) por semana do
 * mês, em vez de um bloco vazio. Com um mês anterior, os blocos voltam a ser mensais.
 */
export function IncomeExpenseWeeksBlock({
  ctx,
  month,
  title,
  subtitle,
}: IncomeExpenseWeeksBlockProps) {
  const q = useQuery(dailyQueryOptions(ctx, month));
  const d = q.data;
  const weeks = d?.weeks ?? [];
  const value = (index: number, key: string) => {
    const w = weeks.find((x) => x.index === index);
    if (!w) return 0;
    return key === 'incomeCents' ? w.incomeCents : w.expenseCents;
  };
  const current = weeks.find((w) => w.status === 'current');
  return (
    <ChartFrame
      title={title}
      subtitle={subtitle}
      summary={
        d
          ? `${cap(formatMonthName(month))} por semana: ${weeks
              .filter((w) => w.status !== 'future')
              .map(
                (w) =>
                  `${formatDayRange(w.from, w.to)}, entrou ${formatMoney(w.incomeCents)} e saiu ${formatMoney(w.expenseCents)}`,
              )
              .join('; ')}.${current ? ' A semana de hoje vai até hoje.' : ''}`
          : 'Entrou e saiu por semana do mês.'
      }
      skeleton="bars"
      legendPlacement="bottom"
      legend={INCOME_EXPENSE_SERIES.map((s) => ({
        label: s.label,
        color: s.color,
        shape: 'square',
      }))}
      state={
        q.isPending
          ? 'loading'
          : q.isError
            ? 'error'
            : d && d.incomeCents === 0 && d.expenseCents === 0
              ? 'empty'
              : 'ready'
      }
      onRetry={() => void q.refetch()}
      empty={{
        title: `Nada lançado em ${formatMonthName(month)} ainda`,
        description:
          'Assim que houver lançamentos, você vai ver quanto entrou e saiu a cada semana.',
      }}
      table={weeksTable(weeks, value, INCOME_EXPENSE_SERIES, title)}
    >
      <WeeksChart
        weeks={weeks}
        data={weeks.map((w) => ({
          index: w.index,
          incomeCents: w.incomeCents,
          expenseCents: w.expenseCents,
        }))}
        series={INCOME_EXPENSE_SERIES}
      />
    </ChartFrame>
  );
}

export interface PaidByWeekBlockProps {
  ctx: FinanceContext;
  month: string;
  /** Membros com cor fixa e nome do ponto de vista de quem vê ("Você", "Laura"). */
  members: readonly { userId: string; label: string; order: 1 | 2; former: boolean }[];
}

/**
 * "Quem pagou, semana a semana" (casal, 1º mês): o mesmo bloco "Quem pagou, mês a mês" enquanto
 * não há mês anterior, com `daily.members` (quanto cada um pagou em cada semana).
 */
export function PaidByWeekBlock({ ctx, month, members }: PaidByWeekBlockProps) {
  const q = useQuery(dailyQueryOptions(ctx, month));
  const d = q.data;
  const weeks = d?.weeks ?? [];
  const paid = new Map(
    (d?.members ?? []).map((m) => [m.userId, new Map(m.weeks.map((w) => [w.index, w.paidCents]))]),
  );
  const total = (userId: string) =>
    [...(paid.get(userId)?.values() ?? [])].reduce((a, b) => a + b, 0);
  const shown = members.filter((m) => !m.former || total(m.userId) > 0);
  const series: WeekSeries[] = shown.map((m) => ({
    key: m.userId,
    label: m.label,
    color: m.order === 1 ? seriesColor.memberA : seriesColor.memberB,
  }));
  const value = (index: number, key: string) => paid.get(key)?.get(index) ?? 0;
  const next = cap(formatMonthName(addMonths(month, 1)));
  return (
    <ChartFrame
      title="Quem pagou, semana a semana"
      subtitle={`Vira mês a mês a partir de ${next.toLocaleLowerCase('pt-BR')}`}
      summary={
        d
          ? `Despesas do casal pagas por cada pessoa em cada semana de ${formatMonthName(month)}: ${shown
              .map((m) => `${m.label}, ${formatMoney(total(m.userId))}`)
              .join('; ')}.`
          : 'Quem pagou as despesas do casal a cada semana.'
      }
      skeleton="bars"
      legendPlacement="bottom"
      legend={series.map((s) => ({ label: s.label, color: s.color, shape: 'square' }))}
      state={
        q.isPending ? 'loading' : q.isError ? 'error' : d?.expenseCents === 0 ? 'empty' : 'ready'
      }
      onRetry={() => void q.refetch()}
      empty={{
        title: 'Sem despesas do casal ainda',
        description: 'Assim que houver lançamentos, você vai ver quem pagou o quê a cada semana.',
      }}
      table={weeksTable(weeks, value, series, 'Quem pagou, semana a semana')}
    >
      <WeeksChart
        weeks={weeks}
        data={weeks.map((w) => ({
          index: w.index,
          ...Object.fromEntries(shown.map((m) => [m.userId, value(w.index, m.userId)])),
        }))}
        series={series}
      />
    </ChartFrame>
  );
}
