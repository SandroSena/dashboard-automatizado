import type { MeResponse, PersonalWidgetId, WidgetSize } from '@repo/shared';
import { noop, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DashboardBoard } from '@/components/dashboard/dashboard-board';
import { EditPanelButton } from '@/components/dashboard/edit-panel-button';
import { useDashboardEditor } from '@/components/dashboard/use-dashboard-editor';
import { FutureMonthNotice } from '@/components/layout/future-month-notice';
import {
  MonthDaysBlock,
  MonthHighlightsBlock,
  MonthPaceBlock,
} from '@/components/dashboard/month-blocks';
import { RecurringForecastBlock } from '@/components/dashboard/recurring-forecast-block';
import { MonthStepper } from '@/components/layout/month-select';
import { Switch } from '@/components/ui/switch';
import { budgetVsActualQueryOptions } from '@/lib/api/budgets';
import { useMonthRange } from '@/lib/api/month-range';
import { PERSONAL_COLUMNS } from '@/lib/dashboard-layout/layout';
import { PERSONAL_CONTEXT, activeHousehold } from '@/lib/finance-context';
import { civilDateOf, formatMonthTitle, formatTime } from '@/lib/format';
import { useMonthSwap, useSessionEntrance } from '@/lib/motion';
import { BanksBlock } from './banks-block';
import { consolidatedQueryOptions, dailyQueryOptions, summaryQueryOptions } from '../api/dashboard';
import {
  consolidatedHeroFigure,
  consolidatedHeroLede,
  heroFigure,
  heroLede,
} from '../lib/headline';
import { MonthGauge } from './month-gauge';
import { OverviewHero } from '@/components/dashboard/overview-hero';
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
 * Visão geral pessoal (redesenho premium, Fase 2): topo com o saldo como número principal e o
 * medidor do mês, faixa de KPIs e o painel de blocos editável (Fase 5, ADR 0022). Cada bloco
 * busca o que precisa; a ordem, a largura e o que aparece vêm do layout salvo da pessoa.
 * Movimento (ADR 0026): troca de mês com saída/entrada dos blocos e entrada no 1º carregamento
 * da sessão.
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
  const queryClient = useQueryClient();
  const showConsolidated = consolidatedOn && Boolean(household);
  const summary = useQuery(summaryQueryOptions(ctx, month));
  const budgets = useQuery(budgetVsActualQueryOptions(ctx, month));
  const consolidated = useQuery({ ...consolidatedQueryOptions(month), enabled: showConsolidated });
  const daily = useQuery(dailyQueryOptions(ctx, month));
  // Meses futuros do seletor: só do pessoal (com a parte do casal ligada, dos dois — ADR 0024).
  const range = useMonthRange({ context: showConsolidated ? 'all' : 'personal' });
  const maxMonth = range?.maxSelectableMonth;
  const today = civilDateOf(now);
  const rootRef = useRef<HTMLDivElement>(null);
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

  // Topo: com a parte do casal ligada, número, frase e medidor acompanham os KPIs (§16).
  const source = showConsolidated ? consolidated : summary;
  const heroReady = source.isSuccess || source.isError;
  // Troca de mês: o mês novo entra quando os números dele chegam (não os do mês anterior).
  const { changeMonth } = useMonthSwap(
    rootRef,
    month,
    onMonthChange,
    (source.isSuccess || source.isError) && !source.isPlaceholderData && !daily.isPlaceholderData,
  );
  // A saudação só entra junto se o topo já abriu com dados (senão ela já estava na tela).
  const [readyAtMount] = useState(heroReady);
  useSessionEntrance(rootRef, heroReady);

  const figure = showConsolidated
    ? consolidated.data && consolidatedHeroFigure(consolidated.data)
    : summary.data && heroFigure(summary.data);
  const lede = showConsolidated
    ? consolidated.data
      ? consolidatedHeroLede(consolidated.data, budgets.data)
      : undefined
    : summary.data
      ? heroLede(summary.data, budgets.data)
      : undefined;
  const ledeText =
    lede ?? (source.isError ? 'Não conseguimos carregar o resumo do mês.' : undefined);
  const updatedAt = summary.data
    ? `atualizado hoje, ${formatTime(new Date(summary.dataUpdatedAt))}`
    : undefined;

  const aside = isFutureMonth ? (
    <FutureMonthNotice
      currentMonth={currentMonth}
      onGoToCurrent={() => {
        changeMonth(currentMonth);
      }}
    />
  ) : showConsolidated ? (
    consolidated.data ? (
      <MonthGauge
        month={consolidated.data.month}
        monthStatus={consolidated.data.monthStatus}
        pace={consolidated.data.pace}
        withHouseholdShare
        updatedAt={updatedAt}
      />
    ) : null
  ) : summary.data ? (
    <MonthGauge
      month={summary.data.month}
      monthStatus={summary.data.monthStatus}
      pace={summary.data.pace}
      updatedAt={updatedAt}
    />
  ) : null;

  const renderBlock = (id: PersonalWidgetId, size: WidgetSize): ReactNode => {
    switch (id) {
      case 'summary':
        return (
          <Kpis
            summary={summary}
            consolidated={showConsolidated ? consolidated : undefined}
            firstMonth={range?.firstMonth}
            average={
              daily.data
                ? {
                    cents: daily.data.averageDailyExpenseCents,
                    previous: daily.data.previousAverage,
                    elapsedDays: daily.data.elapsedDays,
                  }
                : undefined
            }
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
          />
        );
      case 'spending-by-bank':
        // Sempre pessoal (o casal não tem banco), mesmo com a parte do casal ligada.
        return <BanksBlock month={month} consolidated={showConsolidated} />;
      case 'cash-flow':
        return <CashFlowBlock month={month} size={size} />;
      case 'top-expenses':
        return <TopExpensesBlock month={month} monthName={monthName} size={size} />;
      case 'budget-vs-actual':
        return <BudgetBlock budgets={budgets} month={month} monthName={monthName} size={size} />;
      case 'upcoming-installments':
        return <UpcomingInstallmentsBlock size={size} />;
      case 'recurring-forecast':
        // Com a parte do casal ligada: os do casal entram pela sua parte (`consolidated=true`).
        return (
          <RecurringForecastBlock
            ctx={ctx}
            month={month}
            today={today}
            size={size}
            consolidatedHouseholdId={showConsolidated ? household?.id : undefined}
          />
        );
    }
  };

  return (
    <div ref={rootRef} className="contents">
      <DashboardBoard
        editor={editor}
        headingRef={headingRef}
        columns={PERSONAL_COLUMNS}
        sizeLabels={PERSONAL_SIZE_LABELS}
        renderBlock={renderBlock}
        // Entrada (1º carregamento): a faixa de KPIs sobe um pouco; o resto da grade só aparece.
        entrance={(id) =>
          id === 'summary' ? { kind: 'rise', delay: 190, y: 6 } : { kind: 'fade', delay: 240 }
        }
        edit={{
          overline: `${capitalize(monthName)} · Pessoal · modo edição`,
          title: 'Editar painel',
          scopeName: 'Pessoal',
        }}
        header={
          <OverviewHero
            displayName={me.displayName}
            now={now}
            overline={`${capitalize(monthName)} · Pessoal`}
            mobileBetween={scopeTabs}
            animateGreeting={readyAtMount}
            figure={figure}
            lede={ledeText}
            aside={aside}
            controls={
              <>
                {/* Celular: seletor de mês sozinho na 1ª linha (o nome do mês cabe inteiro); o
                    interruptor e "Editar" descem para a de baixo. Computador: Editar · mês ·
                    interruptor, numa linha. */}
                <EditPanelButton
                  onClick={editor.start}
                  buttonRef={editButtonRef}
                  className="order-3 desktop:order-1"
                />
                <div className="order-1 flex w-full items-center gap-2 desktop:order-2 desktop:w-auto">
                  <MonthStepper
                    onPreview={(m) => {
                      // Pré-carrega o mês vizinho (hover/foco nas setas): a troca já encontra os
                      // números no cache.
                      void queryClient.query(summaryQueryOptions(ctx, m)).catch(noop);
                      void queryClient.query(dailyQueryOptions(ctx, m)).catch(noop);
                      void queryClient.query(budgetVsActualQueryOptions(ctx, m)).catch(noop);
                    }}
                    value={month}
                    currentMonth={currentMonth}
                    maxMonth={maxMonth}
                    minMonth={range?.firstMonth}
                    onValueChange={changeMonth}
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
                    className="order-2 max-w-64 min-w-0 flex-1 desktop:order-3 desktop:w-60 desktop:flex-none desktop:shrink-0"
                  />
                ) : null}
              </>
            }
          />
        }
      />
    </div>
  );
}
