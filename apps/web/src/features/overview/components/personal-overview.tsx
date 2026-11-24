import type {
  BudgetVsActualDto,
  ConsolidatedDto,
  MeResponse,
  MonthlySummaryDto,
  TransactionDto,
} from '@repo/shared';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Plus, RotateCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { CashFlowChart } from '@/components/charts/cash-flow-chart';
import { CategoryBars } from '@/components/charts/category-bars';
import { ChartFrame } from '@/components/charts/chart-frame';
import { seriesColor } from '@/components/charts/chart-theme';
import { EvolutionChart } from '@/components/charts/evolution-chart';
import { MonthSelect } from '@/components/layout/month-select';
import { EditorialNote, PageHeadline } from '@/components/layout/page-headline';
import { BudgetProgress } from '@/components/ui/budget-progress';
import { Button } from '@/components/ui/button';
import { DataTable, DescriptionCell, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { KpiStat, KpiStrip } from '@/components/ui/kpi-stat';
import { MoneyText } from '@/components/ui/money-text';
import { SectionBlock } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { blockActionClass } from '@/components/ui/text-link';
import { budgetVsActualQueryOptions } from '@/lib/api/budgets';
import { errorMessage } from '@/lib/api-client';
import { PERSONAL_CONTEXT, activeHousehold } from '@/lib/finance-context';
import { MIN_MONTHS_FOR_SERIES, trimLeadingMonths } from '@/lib/series';
import {
  formatDateShort,
  formatMoney,
  formatMonthAxis,
  formatMonthTitle,
  formatPercent,
  formatTime,
} from '@/lib/format';
import { categoryMarks, markOf, type CategoryMark } from '@/lib/category-marks';
import { baseDescription, PAYMENT_METHOD_LABEL } from '@/lib/labels';
import { openLaunch } from '@/stores/launch-store';
import {
  cashFlowQueryOptions,
  consolidatedQueryOptions,
  evolutionQueryOptions,
  spendingByCategoryQueryOptions,
  summaryQueryOptions,
  topExpensesQueryOptions,
} from '../api/dashboard';
import { consolidatedLead, headlineLead } from '../lib/headline';

const ctx = PERSONAL_CONTEXT;

function capitalize(s: string): string {
  return s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1);
}

/** Ação dos vazios (parecer Fase 2, item 8): todo vazio convida a lançar. */
function LaunchFirst({ label = 'Lançar o primeiro gasto' }: { label?: string }) {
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

function BlockError({ message, onRetry }: { message: string; onRetry: () => void }) {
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

export interface PersonalOverviewProps {
  me: MeResponse;
  now: Date;
  /** Mês escolhido (`YYYY-MM`) e o corrente (para o seletor). */
  month: string;
  currentMonth: string;
  onMonthChange: (month: string) => void;
  /** Consolidado pessoal ligado (pessoais + 50% do casal). */
  consolidated: boolean;
  onConsolidatedChange: (on: boolean) => void;
  /** Abas Pessoal/Casal do mobile (vêm do shell). */
  scopeTabs?: ReactNode;
}

/** Visão geral pessoal com dados reais — grade da v2 (7/5 e, em wide, 4/5/3). */
export function PersonalOverview({
  me,
  now,
  month,
  currentMonth,
  onMonthChange,
  consolidated: consolidatedOn,
  onConsolidatedChange,
  scopeTabs,
}: PersonalOverviewProps) {
  const household = activeHousehold(me);
  const showConsolidated = consolidatedOn && Boolean(household);
  const summary = useQuery(summaryQueryOptions(ctx, month));
  const budgets = useQuery(budgetVsActualQueryOptions(ctx, month));
  const consolidated = useQuery({ ...consolidatedQueryOptions(month), enabled: showConsolidated });
  const monthName = formatMonthTitle(month);

  // Ligado o consolidado, a frase acompanha os KPIs (§16).
  const leadSource = showConsolidated ? consolidated : summary;
  const lead = showConsolidated
    ? consolidated.data
      ? consolidatedLead(consolidated.data, budgets.data)
      : undefined
    : summary.data
      ? headlineLead(summary.data, budgets.data)
      : undefined;
  const leadText =
    lead ?? (leadSource.isError ? 'Não conseguimos carregar o resumo do mês.' : undefined);

  return (
    <>
      <PageHeadline
        displayName={me.displayName}
        now={now}
        overline={`${capitalize(monthName)} · Pessoal`}
        lead={
          leadText ?? (
            <span role="status" aria-live="polite" className="inline-block w-full max-w-md">
              <span className="sr-only">Carregando o resumo…</span>
              <Skeleton className="h-5 w-full" />
            </span>
          )
        }
        mobileBetween={scopeTabs}
        aside={
          <>
            <MonthSelect value={month} currentMonth={currentMonth} onValueChange={onMonthChange} />
            {household ? (
              <Switch
                label="Com a minha parte do casal"
                description="Soma metade das despesas do casal. Só você vê."
                checked={consolidatedOn}
                onCheckedChange={onConsolidatedChange}
                className="max-w-64"
              />
            ) : null}
            {summary.data ? (
              <EditorialNote>
                atualizado hoje, {formatTime(new Date(summary.dataUpdatedAt))}
              </EditorialNote>
            ) : null}
          </>
        }
      />

      <Kpis summary={summary} consolidated={showConsolidated ? consolidated : undefined} />

      <div className="grid grid-cols-1 gap-8 desktop:grid-cols-12 desktop:gap-12">
        <EvolutionBlock month={month} className="desktop:col-span-7" />
        <CategoriesBlock
          month={month}
          monthName={monthName}
          consolidated={showConsolidated ? consolidated : undefined}
          className="desktop:col-span-5"
        />
      </div>

      {/* 2ª linha (§14): wide 4/5/3; 1024–1439 Fluxo 6 + Orçamento 6 e Maiores gastos 12. */}
      <div className="grid grid-cols-1 gap-8 desktop:grid-cols-12 desktop:gap-12">
        <CashFlowBlock month={month} className="desktop:col-span-6 wide:col-span-4" />
        <TopExpensesBlock
          month={month}
          monthName={monthName}
          className="desktop:order-last desktop:col-span-12 wide:order-none wide:col-span-5"
        />
        <BudgetBlock
          budgets={budgets}
          month={month}
          monthName={monthName}
          className="desktop:col-span-6 wide:col-span-3"
        />
      </div>
    </>
  );
}

// ─── KPIs ──────────────────────────────────────────────────────────────────────────────

type SummaryQuery = UseQueryResult<MonthlySummaryDto>;
type ConsolidatedQuery = UseQueryResult<ConsolidatedDto>;

function Kpis({
  summary,
  consolidated,
}: {
  summary: SummaryQuery;
  consolidated: ConsolidatedQuery | undefined;
}) {
  const active = consolidated ?? summary;
  if (active.isError) {
    return (
      <KpiStrip aria-label="Resumo do mês">
        <BlockError
          message={`Não foi possível carregar o resumo. ${errorMessage(active.error)}`}
          onRetry={() => void active.refetch()}
        />
      </KpiStrip>
    );
  }

  if (consolidated) {
    const c = consolidated.data;
    return (
      <KpiStrip aria-label="Resumo do mês com a sua parte do casal">
        <KpiStat
          label="Saldo com o casal"
          value={c ? { kind: 'money', cents: c.balanceCents } : undefined}
        />
        <KpiStat
          label="Gasto total"
          value={c ? { kind: 'money', cents: c.totalExpenseCents } : undefined}
          hint={
            c
              ? `${formatMoney(c.personalExpenseCents)} pessoais + ${formatMoney(c.householdShareCents)} do casal`
              : undefined
          }
        />
        <KpiStat label="Recebido" value={c ? { kind: 'money', cents: c.incomeCents } : undefined} />
        <KpiStat
          label="Sua parte do casal"
          value={c ? { kind: 'money', cents: c.householdShareCents } : undefined}
          hint="Metade das despesas do casal"
        />
      </KpiStrip>
    );
  }

  const s = summary.data;
  const comparison = s ? `vs ${formatMonthAxis(s.previous.month)}` : '';
  const savingsDelta =
    s && s.savingsRate !== null && s.previous.savingsRate !== null
      ? (s.savingsRate - s.previous.savingsRate) * 100
      : null;
  return (
    <KpiStrip aria-label="Resumo do mês">
      <KpiStat
        label="Saldo do mês"
        value={s ? { kind: 'money', cents: s.balanceCents } : undefined}
        {...(s ? { delta: { value: s.change.balanceCents, unit: 'money', comparison } } : {})}
      />
      <KpiStat
        label="Gasto"
        value={s ? { kind: 'money', cents: s.expenseCents } : undefined}
        goodWhen="down"
        {...(s?.change.expenseRatio != null
          ? { delta: { value: s.change.expenseRatio, unit: 'percent', comparison } }
          : {})}
      />
      <KpiStat
        label="Recebido"
        value={s ? { kind: 'money', cents: s.incomeCents } : undefined}
        {...(s?.change.incomeRatio != null
          ? { delta: { value: s.change.incomeRatio, unit: 'percent', comparison } }
          : {})}
      />
      <KpiStat
        label="Taxa de poupança"
        value={s ? { kind: 'percent', ratio: s.savingsRate } : undefined}
        {...(savingsDelta !== null
          ? { delta: { value: savingsDelta, unit: 'points', comparison } }
          : {})}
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

function EvolutionBlock({ month, className }: { month: string; className?: string }) {
  const q = useQuery(evolutionQueryOptions(ctx, month));
  // Meses antes do primeiro lançamento não existem — não são zero (§16).
  const months = trimLeadingMonths(q.data?.months ?? [], hasMoney);
  const last = months[months.length - 1];
  const state = q.isPending
    ? 'loading'
    : q.isError
      ? 'error'
      : months.length < MIN_MONTHS_FOR_SERIES
        ? 'empty'
        : 'ready';
  return (
    <ChartFrame
      className={className}
      title="Evolução mensal"
      subtitle={
        months.length >= MIN_MONTHS_FOR_SERIES
          ? `Recebido e gasto nos últimos ${String(months.length)} meses`
          : 'Recebido e gasto mês a mês'
      }
      summary={
        last
          ? `Em ${formatMonthTitle(last.month)}: recebido ${formatMoney(last.incomeCents)}, gasto ${formatMoney(last.expenseCents)}.`
          : 'Evolução de recebido e gasto mês a mês.'
      }
      state={state}
      onRetry={() => void q.refetch()}
      empty={seriesEmpty(
        months.length,
        months[0]?.month,
        'a evolução de receitas e gastos mês a mês',
      )}
      legend={[
        { label: 'Recebido', color: seriesColor.income, shape: 'line' },
        { label: 'Gasto', color: seriesColor.expense, shape: 'line' },
      ]}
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
              cell: (m) => formatMonthAxis(m.month),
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
              mobile: 'value',
            },
          ]}
        />
      }
    >
      <EvolutionChart data={months} />
    </ChartFrame>
  );
}

function CategoriesBlock({
  month,
  monthName,
  consolidated,
  className,
}: {
  month: string;
  monthName: string;
  consolidated: ConsolidatedQuery | undefined;
  className?: string;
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
        cents: i.totalCents,
        share: i.share,
      }))
    : (personal.data?.items ?? []).map((i) => ({
        id: i.category.id,
        name: i.category.name,
        colorIndex: i.category.colorIndex,
        cents: i.totalCents,
        share: i.share,
      }));
  // Maior valor primeiro: quem repetiria uma cor já usada fica vazada (§16).
  const marks = categoryMarks(raw);
  const items = raw.map((i) => ({ ...i, color: markOf(marks, i.id) }));
  const total = consolidated ? consolidated.data?.totalExpenseCents : personal.data?.totalCents;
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
      className={className}
      title="Para onde foi o dinheiro"
      subtitle={
        total !== undefined && items.length > 0
          ? `${formatMoney(total)} em ${String(items.length)} ${items.length === 1 ? 'categoria' : 'categorias'}${consolidated ? ', com a sua parte do casal' : ''}`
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
        title: `Nenhum gasto em ${monthName}`,
        description:
          'Assim que houver lançamentos, você vai ver seus gastos por categoria neste espaço.',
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
      <CategoryBars items={items} />
    </ChartFrame>
  );
}

function CashFlowBlock({ month, className }: { month: string; className?: string }) {
  const q = useQuery(cashFlowQueryOptions(ctx, month));
  const months = trimLeadingMonths(q.data?.months ?? [], hasMoney);
  const state = q.isPending
    ? 'loading'
    : q.isError
      ? 'error'
      : months.length < MIN_MONTHS_FOR_SERIES
        ? 'empty'
        : 'ready';
  const negatives = months.filter((m) => m.balanceCents < 0).length;
  return (
    <ChartFrame
      className={className}
      title="Fluxo de caixa"
      subtitle={
        months.length >= MIN_MONTHS_FOR_SERIES
          ? `Últimos ${String(months.length)} meses`
          : 'Entradas e saídas por mês'
      }
      summary={
        months.length
          ? negatives === 0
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
              cell: (m) => formatMonthAxis(m.month),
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
              cell: (m) => <MoneyText cents={m.balanceCents} />,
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
  {
    id: 'payment',
    header: 'Pagamento',
    cell: (t) => (t.paymentMethod ? PAYMENT_METHOD_LABEL[t.paymentMethod] : '—'),
    mobile: 'hidden',
    visibleFrom: 'wide',
    className: 'whitespace-nowrap',
  },
  {
    id: 'value',
    header: 'Valor',
    align: 'right',
    cell: (t) => <MoneyText cents={-t.amountCents} />,
    mobile: 'value',
  },
];

function TopExpensesBlock({
  month,
  monthName,
  className,
}: {
  month: string;
  monthName: string;
  className?: string;
}) {
  const q = useQuery(topExpensesQueryOptions(ctx, month));
  const items = q.data?.items ?? [];
  return (
    <SectionBlock
      className={className}
      title="Maiores gastos"
      subtitle={capitalize(monthName.replace(/ de \d{4}$/, ''))}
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
              items.map((t) => ({ id: t.category.id, colorIndex: t.category.colorIndex })),
            ),
          )}
          rows={items}
          getRowId={(t) => t.id}
          empty={
            <EmptyState
              title={`Nenhum gasto em ${monthName}`}
              description="Os cinco maiores gastos do mês aparecem aqui."
              action={<LaunchFirst />}
            />
          }
        />
      )}
    </SectionBlock>
  );
}

type BudgetQuery = UseQueryResult<BudgetVsActualDto>;

function BudgetBlock({
  budgets,
  month,
  monthName,
  className,
}: {
  budgets: BudgetQuery;
  month: string;
  monthName: string;
  className?: string;
}) {
  const items = budgets.data?.items ?? [];
  const attention = items.filter((i) => i.status !== 'ok').length;
  return (
    <SectionBlock
      className={className}
      title="Orçamento x realizado"
      subtitle={
        items.length === 0
          ? monthName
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
        <div className="flex flex-col gap-4">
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
