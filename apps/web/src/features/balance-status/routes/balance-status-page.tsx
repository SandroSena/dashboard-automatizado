import type { BalanceStatusDto } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { createLazyRoute } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { PageTitle } from '@/components/layout/page-title';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SectionBlock } from '@/components/ui/section-header';
import { LoadError } from '@/components/ui/load-error';
import { Skeleton, SkeletonLineChart } from '@/components/ui/skeleton';
import { balanceStatusQueryOptions } from '@/lib/api/balance-status';
import { errorMessage } from '@/lib/api-client';
import { formatMonthName, monthRange } from '@/lib/format';
import { openLaunch } from '@/stores/launch-store';
import { BalanceChartBlock } from '../components/balance-chart-block';
import { AdjustStartingPointLink, HowItWorks } from '../components/how-it-works';
import { CurrentMonthCard, hasRecurringIncome, NextMonthCard } from '../components/month-card';
import { MonthsList } from '../components/months-list';
import { capitalize, dayMonthText } from '../lib/text';

type Current = NonNullable<BalanceStatusDto['current']>;

/**
 * Layout A (revisão de 2026-11-29 do ADR 0028): os dois meses lado a lado no computador, com a
 * conta alinhada linha a linha (os cartões dividem as linhas da grade — `subgrid`, em
 * `month-card.tsx`); abaixo de 1024px um embaixo do outro, o corrente primeiro. Embaixo, o
 * gráfico (só do corrente) e o Mês a mês: lado a lado a partir de 1440px, empilhados antes.
 */
const CARDS = 'grid grid-cols-1 gap-y-12 desktop:grid-cols-2 desktop:gap-x-12 desktop:gap-y-0';
const BOTTOM =
  'grid grid-cols-1 gap-10 wide:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] wide:items-start wide:gap-x-12';

/** Esqueleto de um cartão: cabeçalho, par do topo e as linhas da conta. */
function CardSkeleton({ dashed = false }: { dashed?: boolean }) {
  return (
    <div
      className={
        dashed
          ? 'flex flex-col gap-3 border-t-(length:--size-rule-width) border-dashed border-rule pt-3.5'
          : 'flex flex-col gap-3 rule-t pt-3.5'
      }
    >
      <Skeleton className="h-8 w-40" />
      <div className="flex flex-wrap gap-6">
        <Skeleton className="h-12 w-48 max-w-full" />
        <Skeleton className="h-12 w-48 max-w-full" />
      </div>
      <Skeleton className="h-4 w-56" />
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-4 hairline-b py-2.5">
          <Skeleton className="h-4 w-2/5" />
          <Skeleton className="h-4 w-24" />
        </div>
      ))}
    </div>
  );
}

/** Carregando: a forma dos dois cartões e do gráfico. */
function StatusSkeleton() {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-12">
      <span className="sr-only">Carregando o status financeiro…</span>
      <div className={CARDS}>
        <CardSkeleton />
        <CardSkeleton dashed />
      </div>
      {/* Mesma grade do conteúdo: gráfico e Mês a mês lado a lado a partir de 1440px. */}
      <div className={BOTTOM}>
        <div className="flex flex-col gap-4 rule-t pt-3.5">
          <Skeleton className="h-5 w-36" />
          <SkeletonLineChart />
        </div>
        <div className="flex flex-col gap-3 rule-t pt-3.5">
          <Skeleton className="h-5 w-28" />
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex items-center justify-between gap-4 hairline-b py-3.5">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-4 w-24" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Sem lançamento pessoal, sem ponto de partida e sem recorrente: explica e oferece o Lançar. */
function StatusEmpty() {
  return (
    <EmptyState
      headingLevel="h2"
      title="Ainda não dá para mostrar o seu status"
      description="O saldo aparece assim que houver lançamentos pessoais: receitas, gastos, recorrentes ou parcelas."
      action={
        <div className="flex flex-col items-start gap-3">
          <Button
            icon={<Plus aria-hidden="true" />}
            onClick={() => {
              openLaunch({ scope: 'personal' });
            }}
          >
            Lançar
          </Button>
          <p className="text-body-sm text-text-subtle">
            Ou peça ao Claude:{' '}
            <span className="font-semibold text-text">“recebi 5 mil de salário dia 15”</span>.
          </p>
          <p className="text-body-sm text-text-subtle">
            Já tinha dinheiro (ou dívida) antes de começar? <AdjustStartingPointLink />
          </p>
        </div>
      }
    />
  );
}

/** Tudo começa no próximo mês: o corrente zerado não tem o que desenhar dia a dia. */
function NoChartYet({ current, countedFrom }: { current: Current; countedFrom: string }) {
  return (
    <SectionBlock
      title="Saldo dia a dia"
      subtitle={`${capitalize(formatMonthName(current.month))} · só o mês em andamento`}
    >
      <p className="max-w-prose text-body-sm text-pretty text-text-subtle">
        Nada lançado em {formatMonthName(current.month)}: seus lançamentos começam em{' '}
        {dayMonthText(countedFrom)}. O gráfico aparece quando houver lançamentos no mês em
        andamento.
      </p>
    </SectionBlock>
  );
}

/** O status pronto: os dois meses, o gráfico do corrente, o mês a mês e a nota. */
function StatusContent({ data, current }: { data: BalanceStatusDto; current: Current }) {
  const { next, countedFrom } = data;
  // Datas da API: o 1º dia contado depois do fim do mês corrente = tudo começa no próximo.
  const startsNext = countedFrom !== null && countedFrom > monthRange(current.month).to;
  const withRecurringIncome = hasRecurringIncome(current, next);
  return (
    <div className="flex flex-col gap-12">
      <div data-testid="month-cards" className={CARDS}>
        <CurrentMonthCard
          status={data}
          current={current}
          startsNext={startsNext}
          withRecurringIncome={withRecurringIncome}
        />
        {next ? (
          <NextMonthCard current={current} next={next} withRecurringIncome={withRecurringIncome} />
        ) : null}
      </div>
      <div className={BOTTOM}>
        {startsNext && countedFrom ? (
          <NoChartYet current={current} countedFrom={countedFrom} />
        ) : (
          <BalanceChartBlock status={data} current={current} />
        )}
        <MonthsList months={data.months} />
      </div>
      <HowItWorks startingPoint={data.startingPoint} countedFrom={data.countedFrom} />
    </div>
  );
}

/**
 * Status financeiro (ADR 0028, layout A + N2): quanto sobra — ou falta — no mês corrente e no
 * próximo, e com quanto você chega ao fim de cada um. Só pessoal e só de leitura; tudo pronto
 * da API (`/api/dashboard/balance-status`).
 */
export function BalanceStatusPage() {
  const status = useQuery(balanceStatusQueryOptions);
  const data = status.data;

  return (
    <>
      <title>Status financeiro · Finanças</title>
      <PageTitle
        overline="Só seu · Pessoal"
        title="Status financeiro"
        lead="Quanto sobra — ou falta — em cada mês, e com quanto você chega ao fim dele. Este mês e o próximo."
      />

      {status.isPending ? (
        <StatusSkeleton />
      ) : status.isError ? (
        <LoadError
          size="page"
          message="Não foi possível calcular o status financeiro."
          detail={errorMessage(status.error)}
          onRetry={() => void status.refetch()}
        />
      ) : !data || data.empty || !data.current ? (
        <StatusEmpty />
      ) : (
        <StatusContent data={data} current={data.current} />
      )}
    </>
  );
}

export const Route = createLazyRoute('/_autenticado/status-financeiro')({
  component: BalanceStatusPage,
});
