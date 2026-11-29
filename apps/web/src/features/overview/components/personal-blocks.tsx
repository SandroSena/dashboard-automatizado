import {
  DEFAULT_PERSONAL_LAYOUT,
  widgetAllowedSizes,
  type BudgetVsActualDto,
  type ConsolidatedDto,
  type DailyBreakdownDto,
  type MonthlySummaryDto,
  type PersonalWidgetId,
  type TransactionDto,
  type WidgetSize,
} from '@repo/shared';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useId, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { Plus, RotateCw, Sparkles } from 'lucide-react';
import { CashFlowChart } from '@/components/charts/cash-flow-chart';
import { CategoryBars, type CategoryBarItem } from '@/components/charts/category-bars';
import { ChartFrame } from '@/components/charts/chart-frame';
import { seriesColor } from '@/components/charts/chart-theme';
import { EvolutionChart } from '@/components/charts/evolution-chart';
import { futureSummary, isFuture, monthCell } from '@/components/charts/future-months';
import { IncomeExpenseWeeksBlock } from '@/components/dashboard/month-blocks';
import { BudgetProgress } from '@/components/ui/budget-progress';
import { Button } from '@/components/ui/button';
import { DataTable, DescriptionCell, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { KpiStat, KpiStrip, type KpiValue } from '@/components/ui/kpi-stat';
import { MoneyText } from '@/components/ui/money-text';
import { SectionBlock } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { blockActionClass } from '@/components/ui/text-link';
import { errorMessage } from '@/lib/api-client';
import { categoryMarks, markOf, type CategoryMark } from '@/lib/category-marks';
import type { BlockMeta } from '@/lib/dashboard-layout/layout';
import { PERSONAL_CONTEXT } from '@/lib/finance-context';
import {
  addMonths,
  formatDateShort,
  formatMoney,
  formatMonthAxis,
  formatMonthName,
  formatMonthTitle,
  formatPercent,
} from '@/lib/format';
import { baseDescription, PAYMENT_METHOD_LABEL } from '@/lib/labels';
import { MIN_MONTHS_FOR_SERIES, trimLeadingMonths } from '@/lib/series';
import { cn } from '@/lib/utils';
import { openLaunch } from '@/stores/launch-store';
import {
  cashFlowQueryOptions,
  dailyQueryOptions,
  evolutionQueryOptions,
  spendingByCategoryQueryOptions,
  topExpensesQueryOptions,
} from '../api/dashboard';

const ctx = PERSONAL_CONTEXT;

const PERSONAL_BLOCK_TEXT: Readonly<
  Record<PersonalWidgetId, { title: string; description: string }>
> = {
  summary: {
    title: 'Resumo do mês',
    description: 'Gasto, recebido, taxa de poupança e média por dia',
  },
  'month-pace': {
    title: 'Ritmo do mês',
    description: 'Gasto somado dia a dia e a estimativa do fim do mês',
  },
  'spending-by-category': { title: 'Para onde foi o dinheiro', description: 'Gasto por categoria' },
  'spending-by-bank': {
    title: 'Gastos por banco',
    description: 'Despesas pessoais do mês por banco',
  },
  'month-days': { title: 'Dias do mês', description: 'Calendário com quanto saiu em cada dia' },
  highlights: {
    title: 'Destaques',
    description: 'Estimativa, média por dia, maior gasto e categoria que mais pesou',
  },
  'recent-transactions': {
    title: 'Lançamentos recentes',
    description: 'Os últimos lançamentos do mês',
  },
  evolution: { title: 'Evolução mensal', description: 'Recebido e gasto mês a mês' },
  'budget-vs-actual': {
    title: 'Orçamento x realizado',
    description: 'Quanto já usou de cada orçamento',
  },
  'upcoming-installments': {
    title: 'Próximas parcelas',
    description: 'O que já está comprometido nos próximos meses',
  },
  'cash-flow': { title: 'Fluxo de caixa', description: 'Entrou, saiu e sobrou mês a mês' },
  'top-expenses': { title: 'Maiores gastos', description: 'Os 5 maiores lançamentos do mês' },
};

/**
 * Catálogo dos blocos do painel pessoal na ordem, largura e visibilidade do padrão do contrato
 * (`DEFAULT_PERSONAL_LAYOUT`, opção A "Mês em foco", Fase 7): Resumo G · Ritmo M + Para onde foi
 * P · Dias, Destaques e Recentes P · Evolução P + Orçamento M · Gastos por banco P + Próximas
 * parcelas P (estica); Fluxo de caixa e Maiores gastos ficam ocultos (no catálogo de "Editar
 * painel").
 */
export const personalCatalog: readonly BlockMeta<PersonalWidgetId>[] = DEFAULT_PERSONAL_LAYOUT.map(
  (d) => ({
    id: d.id,
    ...PERSONAL_BLOCK_TEXT[d.id],
    sizes: widgetAllowedSizes[d.id],
    defaultSize: d.size,
    defaultVisible: d.visible,
  }),
);

export const PERSONAL_SIZE_LABELS: Readonly<Record<WidgetSize, string>> = {
  sm: 'Pequeno',
  md: 'Médio',
  lg: 'Grande',
};

export function capitalize(s: string): string {
  return s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1);
}

/** Ação dos vazios (parecer Fase 2, item 8): todo vazio convida a lançar. */
export function LaunchFirst({ label = 'Lançar o primeiro gasto' }: { label?: string }) {
  return (
    <Button
      icon={<Plus aria-hidden="true" />}
      onClick={() => {
        openLaunch({ type: 'expense', scope: 'personal' });
      }}
    >
      {label}
    </Button>
  );
}

export function BlockError({ message, onRetry }: { message: string; onRetry: () => void }) {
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

/**
 * Bloco vazio compacto (Fase 7, opção A): título, uma frase e um botão numa linha só — para
 * Orçamentos e Próximas parcelas quando não há nada, sem ocupar um bloco inteiro.
 */
export function CompactEmpty({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action: ReactNode;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      data-compact=""
      className="flex items-center justify-between gap-3 rule-t pt-3 pb-1"
    >
      <div className="min-w-0">
        <h2 id={titleId} className="font-display text-body font-semibold text-text opsz-section">
          {title}
        </h2>
        <p className="text-body-sm text-text-subtle">{text}</p>
      </div>
      <div className="shrink-0">{action}</div>
    </section>
  );
}

// ─── KPIs ──────────────────────────────────────────────────────────────────────────────

export type SummaryQuery = UseQueryResult<MonthlySummaryDto>;
export type ConsolidatedQuery = UseQueryResult<ConsolidatedDto>;
export type BudgetQuery = UseQueryResult<BudgetVsActualDto>;

/** Média por dia (da API, `daily`) e a variação dela vs o mês anterior inteiro (P4). */
export interface DailyAverage {
  cents: number | null;
  previous: DailyBreakdownDto['previousAverage'];
  elapsedDays: number;
}

const daysText = (n: number) => (n === 1 ? '1 dia' : `${String(n)} dias`);

/**
 * Faixa de KPIs abaixo do topo (redesenho premium, Fase 2 — protótipo `kpisHTML`): o saldo
 * foi para o número principal; aqui ficam Gasto, Recebido, Taxa de poupança e Média por dia,
 * com as variações vs mês anterior que a API já dá. Com a parte do casal ligada: Gasto total,
 * pessoais, a sua parte do casal e o recebido (do consolidado).
 */
export function Kpis({
  summary,
  consolidated,
  firstMonth,
  average,
}: {
  summary: SummaryQuery;
  consolidated: ConsolidatedQuery | undefined;
  /** Primeiro mês com lançamento (`month-range`): diz se é o "1º mês no app". */
  firstMonth?: string | null | undefined;
  /** Média por dia (`daily`); `undefined` enquanto carrega. */
  average?: DailyAverage | undefined;
}) {
  const active = consolidated ?? summary;
  if (active.isError) {
    return (
      <KpiStrip aria-label="Resumo do mês">
        <div className="col-span-full">
          <BlockError
            message={`Não foi possível carregar o resumo. ${errorMessage(active.error)}`}
            onRetry={() => void active.refetch()}
          />
        </div>
      </KpiStrip>
    );
  }

  if (consolidated?.data?.monthStatus === 'future') {
    return <FutureConsolidatedKpis c={consolidated.data} />;
  }
  if (!consolidated && summary.data?.monthStatus === 'future') {
    return <FutureKpis s={summary.data} />;
  }

  if (consolidated) {
    const c = consolidated.data;
    return (
      <KpiStrip aria-label="Resumo do mês com a sua parte do casal">
        <KpiStat
          label="Gasto total"
          value={c ? { kind: 'money', cents: c.totalExpenseCents } : undefined}
          hint="Pessoais + a sua parte do casal"
        />
        <KpiStat
          label="Pessoais"
          value={c ? { kind: 'money', cents: c.personalExpenseCents } : undefined}
          hint="Só os seus lançamentos"
        />
        <KpiStat
          label="Sua parte do casal"
          value={c ? { kind: 'money', cents: c.householdShareCents } : undefined}
          hint="Metade das despesas do casal"
        />
        <KpiStat label="Recebido" value={c ? { kind: 'money', cents: c.incomeCents } : undefined} />
      </KpiStrip>
    );
  }

  const s = summary.data;
  // Sem lançamento no mês anterior (1º mês de uso): nada de "+R$ X vs out" — contexto no lugar.
  if (s && !s.previous.hasTransactions) {
    return <FirstMonthKpis s={s} firstMonth={firstMonth} average={average} />;
  }
  const comparison = s ? `vs ${formatMonthAxis(s.previous.month)}` : '';
  const savingsDelta =
    s && s.savingsRate !== null && s.previous.savingsRate !== null
      ? (s.savingsRate - s.previous.savingsRate) * 100
      : null;
  return (
    <KpiStrip aria-label="Resumo do mês">
      <KpiStat
        label="Gasto"
        value={s ? { kind: 'money', cents: s.expenseCents } : undefined}
        goodWhen="down"
        {...(s?.change.expenseRatio != null
          ? {
              delta: {
                value: s.change.expenseRatio,
                unit: 'percent',
                comparison,
                month: s.previous.month,
              },
            }
          : {})}
      />
      <KpiStat
        label="Recebido"
        value={s ? { kind: 'money', cents: s.incomeCents } : undefined}
        {...(s?.change.incomeRatio != null
          ? {
              delta: {
                value: s.change.incomeRatio,
                unit: 'percent',
                comparison,
                month: s.previous.month,
              },
            }
          : {})}
      />
      <KpiStat
        label="Taxa de poupança"
        value={s ? { kind: 'percent', ratio: s.savingsRate } : undefined}
        {...(savingsDelta !== null
          ? { delta: { value: savingsDelta, unit: 'points', comparison } }
          : {})}
      />
      <AverageKpi average={average} />
    </KpiStrip>
  );
}

/**
 * "Média por dia" (P4: a variação é vs o **mês anterior inteiro**, `daily.previousAverage` —
 * diferente das outras, que comparam o mesmo intervalo de dias; por isso o "inteiro").
 */
function AverageKpi({ average }: { average: DailyAverage | undefined }) {
  if (!average) return <KpiStat label="Média por dia" />;
  if (average.cents === null) {
    return <KpiStat label="Média por dia" value={DASH} hint="Aparece quando o mês começar" />;
  }
  const pa = average.previous;
  if (!pa) {
    return (
      <KpiStat
        label="Média por dia"
        value={{ kind: 'money', cents: average.cents }}
        hint={`em ${daysText(average.elapsedDays)}`}
      />
    );
  }
  return (
    <KpiStat
      label="Média por dia"
      value={{ kind: 'money', cents: average.cents }}
      goodWhen="down"
      delta={{
        value: pa.changeRatio,
        unit: 'percent',
        comparison: `vs ${formatMonthAxis(pa.month)} inteiro`,
        month: pa.month,
      }}
    />
  );
}

const countText = (n: number) => (n === 1 ? '1 lançamento' : `${String(n)} lançamentos`);

/**
 * KPIs sem mês anterior para comparar (Fase 7, opção A): sem seta nem "vs out/26"; a linha de
 * baixo dá contexto (nº de lançamentos, dias contados) e uma nota diz quando a comparação
 * começa. Os números vêm da API (`summary` e `daily`).
 */
function FirstMonthKpis({
  s,
  firstMonth,
  average,
}: {
  s: MonthlySummaryDto;
  firstMonth: string | null | undefined;
  average: DailyAverage | undefined;
}) {
  const open = s.isPartialMonth;
  const firstInApp = firstMonth === s.month;
  const nextMonth = monthOnly(addMonths(s.month, 1));
  const prevMonth = monthOnly(s.previous.month);
  return (
    <div className="flex flex-col gap-3">
      <KpiStrip aria-label="Resumo do mês">
        <KpiStat
          label="Gasto"
          value={{ kind: 'money', cents: s.expenseCents }}
          hint={`${countText(s.expenseCount)} · ${firstInApp ? '1º mês no app' : `sem lançamentos em ${prevMonth}`}`}
        />
        <KpiStat
          label="Recebido"
          value={{ kind: 'money', cents: s.incomeCents }}
          hint={countText(s.incomeCount)}
        />
        <KpiStat
          label="Taxa de poupança"
          value={{ kind: 'percent', ratio: s.savingsRate }}
          hint={
            s.savingsRate === null
              ? 'Sem receitas lançadas'
              : open
                ? 'do que entrou até agora'
                : 'do que entrou no mês'
          }
        />
        {average ? (
          <KpiStat
            label="Média por dia"
            value={average.cents === null ? DASH : { kind: 'money', cents: average.cents }}
            hint={`em ${daysText(average.elapsedDays)}${open ? ' até hoje' : ''}`}
          />
        ) : (
          <KpiStat label="Média por dia" />
        )}
      </KpiStrip>
      <p className="flex items-start gap-2 text-body-sm text-text-subtle">
        <Sparkles aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {firstInApp
          ? open
            ? `Primeiro mês no app: a comparação com o mês anterior começa em ${nextMonth}. Até lá, o painel mostra o mês dia a dia.`
            : 'Primeiro mês no app: não há mês anterior para comparar.'
          : `Sem lançamentos em ${prevMonth}: por isso não há comparação com o mês anterior.`}
      </p>
    </div>
  );
}

/** "fevereiro" (sem o ano), para "sem comparação com fevereiro". */
const monthOnly = (ym: string) => formatMonthTitle(ym).replace(/ de \d{4}$/, '');

const DASH: KpiValue = { kind: 'empty' };

/**
 * Num mês futuro (Fase 6, opção A): mesmo painel, com "—" e o motivo onde não há o que medir.
 * "Gasto" vira "Já lançado" e não tem variação (comparar com o mês anterior não diz nada); o
 * já lançado também é o número do topo. Valores vêm da API.
 */
function FutureKpis({ s }: { s: MonthlySummaryDto }) {
  return (
    <KpiStrip aria-label="Resumo do mês (mês futuro)">
      <KpiStat
        label="Já lançado"
        value={{ kind: 'money', cents: s.expenseCents }}
        hint={`Sem comparação com ${monthOnly(s.previous.month)}`}
      />
      <KpiStat
        label="Recebido"
        value={s.incomeCents > 0 ? { kind: 'money', cents: s.incomeCents } : DASH}
        hint={s.incomeCents > 0 ? 'Já lançado' : 'Nada lançado ainda'}
      />
      <KpiStat
        label="Taxa de poupança"
        value={DASH}
        hint={s.incomeCents > 0 ? 'Aparece quando o mês começar' : 'Sem receitas lançadas'}
      />
      <KpiStat label="Média por dia" value={DASH} hint="Aparece quando o mês começar" />
    </KpiStrip>
  );
}

function FutureConsolidatedKpis({ c }: { c: ConsolidatedDto }) {
  return (
    <KpiStrip aria-label="Resumo do mês com a sua parte do casal (mês futuro)">
      <KpiStat
        label="Já lançado"
        value={{ kind: 'money', cents: c.totalExpenseCents }}
        hint="Pessoais + a sua parte do casal"
      />
      <KpiStat
        label="Pessoais"
        value={{ kind: 'money', cents: c.personalExpenseCents }}
        hint="Já lançados"
      />
      <KpiStat
        label="Sua parte do casal"
        value={{ kind: 'money', cents: c.householdShareCents }}
        hint="Metade das despesas do casal já lançadas"
      />
      <KpiStat
        label="Recebido"
        value={c.incomeCents > 0 ? { kind: 'money', cents: c.incomeCents } : DASH}
        hint={c.incomeCents > 0 ? 'Já lançado' : 'Nada lançado ainda'}
      />
    </KpiStrip>
  );
}

// ─── Blocos ────────────────────────────────────────────────────────────────────────────

const hasMoney = (m: { incomeCents: number; expenseCents: number }) =>
  m.incomeCents !== 0 || m.expenseCents !== 0;

/** Estado vazio das séries (§16): sem dados nenhum convida a lançar; com 1 mês, explica. */
function seriesEmpty(count: number, firstMonth: string | undefined, shows: string) {
  if (count === 0) {
    return {
      title: 'Nada lançado nos últimos meses',
      description: `Assim que houver lançamentos, você vai ver ${shows} neste espaço.`,
      action: <LaunchFirst />,
    };
  }
  return {
    title: 'A evolução aparece a partir do segundo mês',
    description: firstMonth
      ? `Por enquanto há lançamentos só em ${formatMonthTitle(firstMonth)}.`
      : undefined,
  };
}

/** Evolução mensal. Pequeno: sem legenda (os números ficam em "ver tabela") e 1 mês a cada 3. */
export function EvolutionBlock({ month, size }: { month: string; size: WidgetSize }) {
  const q = useQuery(evolutionQueryOptions(ctx, month));
  // Meses antes do primeiro lançamento não existem — não são zero (§16).
  const months = trimLeadingMonths(q.data?.months ?? [], hasMoney);
  const last = months[months.length - 1];
  const lastPresent = [...months].reverse().find((m) => !isFuture(m));
  const reachesFuture = months.some(isFuture);
  const small = size === 'sm';
  // Estimativa do mês em andamento (tracejada em cima do gasto): vem pronta do `daily` da API.
  const currentMonth = months.find((m) => m.monthStatus === 'current')?.month;
  const currentDaily = useQuery({
    ...dailyQueryOptions(ctx, currentMonth ?? month),
    enabled: currentMonth !== undefined,
  });
  const estimateCents = currentMonth ? (currentDaily.data?.projection?.expenseCents ?? null) : null;
  // 1º mês (só o mês escolhido tem lançamento): as semanas do mês em vez de um vazio (p. 11).
  if (q.isSuccess && months.length === 1) {
    return (
      <IncomeExpenseWeeksBlock
        ctx={ctx}
        month={month}
        title={`Semanas de ${formatMonthName(month)}`}
        subtitle="Enquanto não há um mês anterior, a evolução mostra as semanas"
      />
    );
  }
  const state = q.isPending
    ? 'loading'
    : q.isError
      ? 'error'
      : months.length < MIN_MONTHS_FOR_SERIES
        ? 'empty'
        : 'ready';
  return (
    <ChartFrame
      title="Evolução mensal"
      subtitle={
        months.length >= MIN_MONTHS_FOR_SERIES && months[0] && last
          ? reachesFuture
            ? `Recebido e gasto de ${formatMonthAxis(months[0].month)} a ${formatMonthAxis(last.month)}`
            : `Recebido e gasto nos últimos ${String(months.length)} meses`
          : 'Recebido e gasto mês a mês'
      }
      summary={
        last
          ? reachesFuture
            ? `${futureSummary(months)} Em ${formatMonthTitle(last.month)}: gasto já lançado ${formatMoney(last.expenseCents)}.${lastPresent ? ` Em ${formatMonthTitle(lastPresent.month)}: recebido ${formatMoney(lastPresent.incomeCents)}, gasto ${formatMoney(lastPresent.expenseCents)}.` : ''}`
            : `Em ${formatMonthTitle(last.month)}: recebido ${formatMoney(last.incomeCents)}, gasto ${formatMoney(last.expenseCents)}.`
          : 'Evolução de recebido e gasto mês a mês.'
      }
      state={state}
      onRetry={() => void q.refetch()}
      empty={seriesEmpty(
        months.length,
        months[0]?.month,
        'a evolução de receitas e gastos mês a mês',
      )}
      legendPlacement="bottom"
      legend={[
        { label: 'Recebido', color: seriesColor.income, shape: 'square' },
        { label: 'Gasto', color: seriesColor.expense, shape: 'square' },
        ...(estimateCents !== null
          ? [{ label: 'Estimativa do mês', color: seriesColor.expense, shape: 'dashed' as const }]
          : []),
        ...(reachesFuture
          ? [
              {
                label: 'Gasto lançado (mês futuro)',
                color: seriesColor.expense,
                shape: 'hatch' as const,
              },
            ]
          : []),
      ]}
      footer={
        currentMonth
          ? `${capitalize(formatMonthName(currentMonth))} ainda está em andamento: as barras dele vêm mais apagadas.`
          : undefined
      }
      table={
        <DataTable
          caption="Recebido e gasto por mês"
          captionHidden
          rows={[...months].reverse()}
          getRowId={(m) => m.month}
          columns={[
            {
              id: 'month',
              header: 'Mês',
              cell: monthCell,
              mobile: 'primary',
            },
            {
              id: 'in',
              header: 'Recebido',
              align: 'right',
              // Recebido para em hoje: mês futuro sem receita lançada não é zero.
              cell: (m) => (isFuture(m) ? '—' : <MoneyText cents={m.incomeCents} />),
              mobile: 'secondary',
            },
            {
              id: 'out',
              header: 'Gasto',
              align: 'right',
              cell: (m) => <MoneyText cents={m.expenseCents} />,
              mobile: 'value',
            },
          ]}
        />
      }
    >
      <EvolutionChart
        data={months}
        estimateCents={estimateCents}
        {...(small && months.length > 6 ? { tickEvery: 3 } : {})}
      />
    </ChartFrame>
  );
}

/**
 * Quantas categorias o bloco mostra antes de juntar o resto em "Mais N categorias" — a mesma
 * regra em qualquer largura e no celular (parecer da Fase 4 premium); a tabela tem todas.
 */
const TOP_CATEGORIES = 6;

/**
 * Agrupa o que passa das N maiores em "Mais N categorias" (só exibição: soma valores e
 * participações que já vieram da API; a tabela continua com todas). Não se chama "Outras" para
 * não confundir com a categoria "Outros" (Fase 5, opção 3).
 */
function groupOthers(items: readonly CategoryBarItem[], top: number): CategoryBarItem[] {
  if (items.length <= top + 1) return [...items];
  const rest = items.slice(top);
  return [
    ...items.slice(0, top),
    {
      id: 'mais-categorias',
      name: `Mais ${String(rest.length)} categorias`,
      color: 'other',
      cents: rest.reduce((a, i) => a + Number(i.cents), 0),
      share: rest.reduce((a, i) => a + i.share, 0),
    },
  ];
}

/** Para onde foi o dinheiro: 6 maiores + "Mais N categorias", em qualquer largura. */
export function CategoriesBlock({
  month,
  monthName,
  consolidated,
}: {
  month: string;
  monthName: string;
  consolidated: ConsolidatedQuery | undefined;
}) {
  const personal = useQuery({
    ...spendingByCategoryQueryOptions(ctx, month),
    enabled: !consolidated,
  });
  const source = consolidated ?? personal;
  const raw = consolidated
    ? (consolidated.data?.items ?? []).map((i) => ({
        id: i.key,
        name: i.name,
        colorIndex: i.colorIndex,
        customColor: i.customColor,
        systemKey: i.systemKey,
        cents: i.totalCents,
        share: i.share,
      }))
    : (personal.data?.items ?? []).map((i) => ({
        id: i.category.id,
        name: i.category.name,
        colorIndex: i.category.colorIndex,
        customColor: i.category.customColor,
        systemKey: i.category.systemKey,
        cents: i.totalCents,
        share: i.share,
      }));
  // Maior valor primeiro: quem repetiria uma cor já usada fica vazada (§16).
  const marks = categoryMarks(raw);
  const items = raw.map((i) => ({ ...i, color: markOf(marks, i.id) }));
  const shown = groupOthers(items, TOP_CATEGORIES);
  const total = consolidated ? consolidated.data?.totalExpenseCents : personal.data?.totalCents;
  const future = (consolidated ? consolidated.data : personal.data)?.monthStatus === 'future';
  const state = source.isPending
    ? 'loading'
    : source.isError
      ? 'error'
      : items.length === 0
        ? 'empty'
        : 'ready';
  const [top, second] = items;
  return (
    <ChartFrame
      title={future ? 'Para onde vai o dinheiro' : 'Para onde foi o dinheiro'}
      subtitle={
        total !== undefined && items.length > 0
          ? `${future ? 'Já lançado: ' : ''}${formatMoney(total)} em ${String(items.length)} ${items.length === 1 ? 'categoria' : 'categorias'}${consolidated ? ', com a sua parte do casal' : ''}`
          : monthName
      }
      summary={
        top
          ? `${top.name} é a maior categoria (${formatPercent(top.share)})${second ? `, seguida de ${second.name} (${formatPercent(second.share)})` : ''}.`
          : `Gastos por categoria em ${monthName}.`
      }
      skeleton="hbars"
      state={state}
      onRetry={() => void source.refetch()}
      empty={{
        title: future ? `Nada lançado em ${monthName} ainda` : `Nenhum gasto em ${monthName}`,
        description: future
          ? 'Parcelas e lançamentos com data neste mês aparecem aqui.'
          : 'Assim que houver lançamentos, você vai ver seus gastos por categoria neste espaço.',
        action: <LaunchFirst />,
      }}
      table={
        <DataTable
          caption="Gasto por categoria"
          captionHidden
          rows={items}
          getRowId={(c) => c.id}
          columns={[
            { id: 'name', header: 'Categoria', cell: (c) => c.name, mobile: 'primary' },
            {
              id: 'share',
              header: '%',
              align: 'right',
              cell: (c) => formatPercent(c.share),
              mobile: 'secondary',
            },
            {
              id: 'value',
              header: 'Valor',
              align: 'right',
              cell: (c) => <MoneyText cents={c.cents} />,
              mobile: 'value',
            },
          ]}
        />
      }
    >
      <CategoryBars items={shown} />
    </ChartFrame>
  );
}

/** Meses do Fluxo de caixa por largura: P 4, M 6, G 12 (a API manda 6; o G usa a série de 12). */
const CASH_FLOW_MONTHS: Readonly<Record<WidgetSize, number>> = { sm: 4, md: 6, lg: 12 };

export function CashFlowBlock({ month, size }: { month: string; size: WidgetSize }) {
  const wide = size === 'lg';
  const six = useQuery({ ...cashFlowQueryOptions(ctx, month), enabled: !wide });
  const twelve = useQuery({ ...evolutionQueryOptions(ctx, month), enabled: wide });
  const q = wide ? twelve : six;
  const months = trimLeadingMonths(q.data?.months ?? [], hasMoney).slice(-CASH_FLOW_MONTHS[size]);
  if (q.isSuccess && months.length === 1) {
    return (
      <IncomeExpenseWeeksBlock
        ctx={ctx}
        month={month}
        title="Fluxo de caixa"
        subtitle={`Semanas de ${formatMonthName(month)}, enquanto não há um mês anterior`}
      />
    );
  }
  const state = q.isPending
    ? 'loading'
    : q.isError
      ? 'error'
      : months.length < MIN_MONTHS_FOR_SERIES
        ? 'empty'
        : 'ready';
  // Saldo para em hoje: só os meses que já começaram contam como positivo/negativo.
  const present = months.filter((m) => !isFuture(m));
  const reachesFuture = present.length < months.length;
  const negatives = present.filter((m) => m.balanceCents < 0).length;
  const first = months[0];
  const last = months[months.length - 1];
  const balanceText = present.length
    ? negatives === 0
      ? `Saldo positivo em todos os ${String(present.length)} meses que já começaram.`
      : `Saldo negativo em ${String(negatives)} de ${String(present.length)} meses que já começaram.`
    : '';
  return (
    <ChartFrame
      title="Fluxo de caixa"
      subtitle={
        months.length >= MIN_MONTHS_FOR_SERIES && first && last
          ? reachesFuture
            ? `${formatMonthAxis(first.month)} a ${formatMonthAxis(last.month)}`
            : `Últimos ${String(months.length)} meses`
          : 'Entradas e saídas por mês'
      }
      summary={
        months.length
          ? reachesFuture
            ? `${balanceText} ${futureSummary(months)} Barras hachuradas nos meses futuros.`
            : negatives === 0
              ? `Saldo positivo em todos os ${String(months.length)} meses.`
              : `Saldo negativo em ${String(negatives)} de ${String(months.length)} meses.`
          : 'Recebido, gasto e saldo por mês.'
      }
      skeleton="bars"
      legendPlacement="bottom"
      state={state}
      onRetry={() => void q.refetch()}
      empty={seriesEmpty(months.length, months[0]?.month, 'quanto entrou e saiu a cada mês')}
      legend={[
        { label: 'Recebido', color: seriesColor.income, shape: 'square' },
        { label: 'Gasto', color: seriesColor.expense, shape: 'square' },
        { label: 'Saldo', color: seriesColor.balance, shape: 'line' },
        ...(reachesFuture
          ? [
              {
                label: 'Já lançado (mês futuro)',
                color: seriesColor.expense,
                shape: 'hatch' as const,
              },
            ]
          : []),
      ]}
      table={
        <DataTable
          caption="Fluxo de caixa por mês"
          captionHidden
          rows={[...months].reverse()}
          getRowId={(m) => m.month}
          columns={[
            {
              id: 'month',
              header: 'Mês',
              cell: monthCell,
              mobile: 'primary',
            },
            {
              id: 'in',
              header: 'Recebido',
              align: 'right',
              cell: (m) => <MoneyText cents={m.incomeCents} />,
              mobile: 'secondary',
            },
            {
              id: 'out',
              header: 'Gasto',
              align: 'right',
              cell: (m) => <MoneyText cents={m.expenseCents} />,
              mobile: 'secondary',
            },
            {
              id: 'bal',
              header: 'Saldo',
              align: 'right',
              cell: (m) => (isFuture(m) ? '—' : <MoneyText cents={m.balanceCents} />),
              mobile: 'value',
            },
          ]}
        />
      }
    >
      <CashFlowChart data={months} />
    </ChartFrame>
  );
}

const topColumns = (
  marks: Map<string, CategoryMark>,
  withPayment: boolean,
): readonly DataTableColumn<TransactionDto>[] => [
  {
    id: 'date',
    header: 'Data',
    cell: (t) => (
      <span className="text-text-subtle tabular-nums">{formatDateShort(t.occurredOn)}</span>
    ),
    mobile: 'secondary',
    className: 'w-16 whitespace-nowrap',
  },
  {
    id: 'description',
    header: 'Descrição',
    cell: (t) => (
      <DescriptionCell
        description={
          t.installment
            ? `${baseDescription(t)} (${String(t.installment.number)}/${String(t.installment.total)})`
            : t.description
        }
        category={t.category.name}
        color={markOf(marks, t.category.id)}
      />
    ),
    mobile: 'primary',
    truncate: true,
  },
  ...(withPayment
    ? [
        {
          id: 'payment',
          header: 'Pagamento',
          cell: (t: TransactionDto) =>
            t.paymentMethod ? PAYMENT_METHOD_LABEL[t.paymentMethod] : '—',
          mobile: 'hidden' as const,
          visibleFrom: 'desktop' as const,
          className: 'whitespace-nowrap',
        },
      ]
    : []),
  {
    id: 'value',
    header: 'Valor',
    align: 'right',
    cell: (t) => <MoneyText cents={-t.amountCents} tone="semantic" />,
    mobile: 'value',
  },
];

/** Maiores gastos. Pequeno: data, descrição e valor; Médio/Grande: + forma de pagamento. */
export function TopExpensesBlock({
  month,
  monthName,
  size,
}: {
  month: string;
  monthName: string;
  size: WidgetSize;
}) {
  const q = useQuery(topExpensesQueryOptions(ctx, month));
  const items = q.data?.items ?? [];
  const future = q.data?.monthStatus === 'future';
  return (
    <SectionBlock
      title="Maiores gastos"
      subtitle={`${capitalize(monthName.replace(/ de \d{4}$/, ''))}${future ? ' · já lançados' : ''}`}
      actions={
        items.length > 0 ? (
          <Link
            to="/lancamentos"
            search={{ mes: month, tipo: 'despesa' }}
            className={blockActionClass}
          >
            ver todos
          </Link>
        ) : null
      }
    >
      {q.isPending ? (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Carregando maiores gastos…</span>
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      ) : q.isError ? (
        <BlockError
          message="Não foi possível carregar os maiores gastos."
          onRetry={() => void q.refetch()}
        />
      ) : (
        <DataTable
          caption={`Maiores gastos de ${monthName}`}
          captionHidden
          columns={topColumns(
            categoryMarks(
              items.map((t) => ({
                id: t.category.id,
                colorIndex: t.category.colorIndex,
                customColor: t.category.customColor,
                systemKey: t.category.systemKey,
              })),
            ),
            size !== 'sm',
          )}
          rows={items}
          getRowId={(t) => t.id}
          empty={
            <EmptyState
              title={future ? `Nada lançado em ${monthName} ainda` : `Nenhum gasto em ${monthName}`}
              description={
                future
                  ? 'Parcelas e lançamentos com data neste mês aparecem aqui.'
                  : 'Os cinco maiores gastos do mês aparecem aqui.'
              }
              action={<LaunchFirst />}
            />
          }
        />
      )}
    </SectionBlock>
  );
}

/** Orçamento x realizado. Pequeno: lista; Médio/Grande: duas colunas de barras. */
export function BudgetBlock({
  budgets,
  month,
  monthName,
  size,
}: {
  budgets: BudgetQuery;
  month: string;
  monthName: string;
  size: WidgetSize;
}) {
  const items = budgets.data?.items ?? [];
  const attention = items.filter((i) => i.status !== 'ok').length;
  const future = budgets.data?.monthStatus === 'future';
  // Sem orçamento no mês: uma linha com botão, sem ocupar um bloco inteiro (opção A).
  if (budgets.isSuccess && items.length === 0) {
    return (
      <CompactEmpty
        title="Orçamentos"
        text={`Nenhum limite em ${monthName.replace(/ de \d{4}$/, '')}.`}
        action={
          <Button asChild variant="secondary" size="sm">
            <Link to="/orcamentos" search={{ mes: month }} aria-label="Definir orçamentos">
              Definir
            </Link>
          </Button>
        }
      />
    );
  }
  return (
    <SectionBlock
      title="Orçamento x realizado"
      subtitle={
        items.length === 0
          ? monthName
          : future
            ? 'Só o que já foi lançado'
            : attention === 0
              ? 'Tudo dentro do orçamento'
              : attention === 1
                ? '1 categoria pede atenção'
                : `${String(attention)} categorias pedem atenção`
      }
      actions={
        items.length > 0 ? (
          <Link to="/orcamentos" search={{ mes: month }} className={blockActionClass}>
            editar
          </Link>
        ) : null
      }
    >
      {budgets.isPending ? (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">Carregando orçamentos…</span>
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : budgets.isError ? (
        <BlockError
          message="Não foi possível carregar os orçamentos."
          onRetry={() => void budgets.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          title="Nenhum orçamento no mês"
          description="Defina um limite por categoria e acompanhe aqui quanto já foi."
          action={
            <Button asChild variant="secondary">
              <Link to="/orcamentos" search={{ mes: month }}>
                Definir orçamentos
              </Link>
            </Button>
          }
        />
      ) : (
        <div
          className={cn(
            'grid grid-cols-1 gap-4',
            size !== 'sm' && 'tablet:grid-cols-2 tablet:gap-x-8',
          )}
        >
          {items.map((b) => (
            <BudgetProgress
              key={b.budgetId}
              label={b.category.name}
              spentCents={b.spentCents}
              budgetCents={b.budgetCents}
              ratio={b.ratio}
              remainingCents={b.remainingCents}
              status={b.status}
            />
          ))}
        </div>
      )}
    </SectionBlock>
  );
}
