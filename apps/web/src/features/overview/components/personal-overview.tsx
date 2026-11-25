import type { MeResponse, PersonalWidgetId, WidgetSize } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { DashboardBoard } from '@/components/dashboard/dashboard-board';
import { EditPanelButton } from '@/components/dashboard/edit-panel-button';
import { useDashboardEditor } from '@/components/dashboard/use-dashboard-editor';
import { FutureMonthNotice } from '@/components/layout/future-month-notice';
import {
  MonthDaysBlock,
  MonthHighlightsBlock,
  MonthPaceBlock,
} from '@/components/dashboard/month-blocks';
import { MonthStepper } from '@/components/layout/month-select';
import { EditorialNote, PageHeadline } from '@/components/layout/page-headline';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { budgetVsActualQueryOptions } from '@/lib/api/budgets';
import { useMonthRange } from '@/lib/api/month-range';
import { PERSONAL_COLUMNS } from '@/lib/dashboard-layout/layout';
import { PERSONAL_CONTEXT, activeHousehold } from '@/lib/finance-context';
import { civilDateOf, formatMonthTitle, formatTime } from '@/lib/format';
import { consolidatedQueryOptions, dailyQueryOptions, summaryQueryOptions } from '../api/dashboard';
import { consolidatedLead, headlineLead } from '../lib/headline';
import {
  BudgetBlock,
  capitalize,
  CashFlowBlock,
  CategoriesBlock,
  EvolutionBlock,
  Kpis,
  PERSONAL_SIZE_LABELS,
  personalCatalog,
  TopExpensesBlock,
} from './personal-blocks';
import { MonthRuler } from './month-ruler';
import { RecentTransactionsBlock } from './recent-transactions-block';
import { UpcomingInstallmentsBlock } from './upcoming-installments-block';

const ctx = PERSONAL_CONTEXT;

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
  /** Abrir já no modo edição (atalho de Preferências: `?editar=true`). */
  startEditing?: boolean;
  onStartEditingConsumed?: () => void;
}

/**
 * Visão geral pessoal: manchete + painel de blocos editável (Fase 5, ADR 0022). Cada bloco
 * busca o que precisa; a ordem, a largura e o que aparece vêm do layout salvo da pessoa.
 */
export function PersonalOverview({
  me,
  now,
  month,
  currentMonth,
  onMonthChange,
  consolidated: consolidatedOn,
  onConsolidatedChange,
  scopeTabs,
  startEditing = false,
  onStartEditingConsumed,
}: PersonalOverviewProps) {
  const household = activeHousehold(me);
  const showConsolidated = consolidatedOn && Boolean(household);
  const summary = useQuery(summaryQueryOptions(ctx, month));
  const budgets = useQuery(budgetVsActualQueryOptions(ctx, month));
  const consolidated = useQuery({ ...consolidatedQueryOptions(month), enabled: showConsolidated });
  const daily = useQuery(dailyQueryOptions(ctx, month));
  // Meses futuros do seletor: só do pessoal (com a parte do casal ligada, dos dois — ADR 0024).
  const range = useMonthRange({ context: showConsolidated ? 'all' : 'personal' });
  const maxMonth = range?.maxSelectableMonth;
  const today = civilDateOf(now);
  const isFutureMonth =
    (showConsolidated ? consolidated.data?.monthStatus : summary.data?.monthStatus) === 'future';
  const monthName = formatMonthTitle(month);
  const { editor, headingRef, editButtonRef } = useDashboardEditor({
    ctx,
    catalog: personalCatalog,
    scopeLabel: 'pessoal',
  });

  const { start, status } = editor;
  useEffect(() => {
    if (startEditing && status === 'ready') {
      start();
      onStartEditingConsumed?.();
    }
  }, [startEditing, status, start, onStartEditingConsumed]);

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

  const renderBlock = (id: PersonalWidgetId, size: WidgetSize): ReactNode => {
    switch (id) {
      case 'summary':
        return (
          <Kpis
            summary={summary}
            consolidated={showConsolidated ? consolidated : undefined}
            firstMonth={range?.firstMonth}
            averageDailyCents={daily.data?.averageDailyExpenseCents}
          />
        );
      case 'month-pace':
        return (
          <MonthPaceBlock
            ctx={ctx}
            month={month}
            variant="personal"
            size={size}
            compare={summary.data?.previous.hasTransactions === true}
          />
        );
      case 'month-days':
        return <MonthDaysBlock ctx={ctx} month={month} variant="personal" />;
      case 'highlights':
        return <MonthHighlightsBlock ctx={ctx} month={month} variant="personal" />;
      case 'recent-transactions':
        return <RecentTransactionsBlock month={month} today={today} />;
      case 'evolution':
        return <EvolutionBlock month={month} size={size} />;
      case 'spending-by-category':
        return (
          <CategoriesBlock
            month={month}
            monthName={monthName}
            consolidated={showConsolidated ? consolidated : undefined}
            size={size}
          />
        );
      case 'cash-flow':
        return <CashFlowBlock month={month} size={size} />;
      case 'top-expenses':
        return <TopExpensesBlock month={month} monthName={monthName} size={size} />;
      case 'budget-vs-actual':
        return <BudgetBlock budgets={budgets} month={month} monthName={monthName} size={size} />;
      case 'upcoming-installments':
        return <UpcomingInstallmentsBlock size={size} />;
    }
  };

  return (
    <DashboardBoard
      editor={editor}
      headingRef={headingRef}
      columns={PERSONAL_COLUMNS}
      sizeLabels={PERSONAL_SIZE_LABELS}
      renderBlock={renderBlock}
      before={
        isFutureMonth ? (
          <FutureMonthNotice
            currentMonth={currentMonth}
            onGoToCurrent={() => {
              onMonthChange(currentMonth);
            }}
          />
        ) : // Régua do mês: logo abaixo da manchete, antes dos KPIs (não é bloco). Com a parte do
        // casal ligada ela usa o `pace` do consolidado (P4), na mesma base dos KPIs.
        showConsolidated ? (
          consolidated.data ? (
            <MonthRuler
              month={consolidated.data.month}
              monthStatus={consolidated.data.monthStatus}
              pace={consolidated.data.pace}
              withHouseholdShare
            />
          ) : null
        ) : summary.data ? (
          <MonthRuler
            month={summary.data.month}
            monthStatus={summary.data.monthStatus}
            pace={summary.data.pace}
          />
        ) : null
      }
      edit={{
        overline: `${capitalize(monthName)} · Pessoal · modo edição`,
        title: 'Editar painel',
        scopeName: 'Pessoal',
      }}
      header={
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
              <div className="flex w-full items-center gap-2 desktop:w-auto">
                <EditPanelButton
                  onClick={editor.start}
                  buttonRef={editButtonRef}
                  className="order-last desktop:order-first"
                />
                <MonthStepper
                  value={month}
                  currentMonth={currentMonth}
                  maxMonth={maxMonth}
                  minMonth={range?.firstMonth}
                  onValueChange={onMonthChange}
                  className="min-w-0 flex-1 desktop:flex-none"
                  selectClassName="desktop:w-52 desktop:flex-none"
                />
              </div>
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
      }
    />
  );
}
