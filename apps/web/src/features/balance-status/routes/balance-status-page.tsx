import type { BalanceStatusDto } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { createLazyRoute } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { PageTitle } from '@/components/layout/page-title';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadError } from '@/components/ui/load-error';
import { Skeleton, SkeletonLineChart } from '@/components/ui/skeleton';
import { balanceStatusQueryOptions } from '@/lib/api/balance-status';
import { errorMessage } from '@/lib/api-client';
import { openLaunch } from '@/stores/launch-store';
import { BalanceChartBlock } from '../components/balance-chart-block';
import { BalanceHero } from '../components/balance-hero';
import { AdjustStartingPointLink, HowItWorks } from '../components/how-it-works';
import { MonthAccount } from '../components/month-account';
import { MonthsList } from '../components/months-list';

type Current = NonNullable<BalanceStatusDto['current']>;

/**
 * Layout A: número + conta na coluna da esquerda; gráfico + mês a mês na da direita. Cada coluna
 * é uma pilha própria (a conta fica logo abaixo do número, sem o vão que a linha da grade
 * deixaria quando o gráfico é mais alto). No celular as duas pilhas se empilham na mesma ordem.
 */
const GRID =
  'grid grid-cols-1 gap-10 desktop:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] desktop:items-start desktop:gap-x-12';
const STACK = 'flex min-w-0 flex-col gap-10';

/** Carregando: a forma do número, da conta e do gráfico. */
function StatusSkeleton() {
  return (
    <div role="status" aria-live="polite" className={GRID}>
      <span className="sr-only">Carregando o status financeiro…</span>
      <div className={STACK}>
        <div className="flex flex-col gap-3 rule-t pt-3.5">
          <Skeleton className="h-3 w-48" />
          <Skeleton className="h-16 w-72 max-w-full" />
          <Skeleton className="h-4 w-56" />
        </div>
        <div className="flex flex-col gap-3 rule-t pt-3.5">
          <Skeleton className="h-5 w-44" />
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex items-center justify-between gap-4 hairline-b py-2.5">
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-4 w-24" />
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-4 rule-t pt-3.5">
        <Skeleton className="h-5 w-36" />
        <SkeletonLineChart />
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

/** O status pronto: número, conta, gráfico, mês a mês e a nota. */
function StatusContent({ data, current }: { data: BalanceStatusDto; current: Current }) {
  return (
    <>
      <div className={GRID}>
        <div className={STACK}>
          <BalanceHero today={data.today} current={current} />
          <MonthAccount today={data.today} current={current} startingPoint={data.startingPoint} />
        </div>
        <div className={STACK}>
          <BalanceChartBlock status={data} current={current} />
          <MonthsList months={data.months} />
        </div>
      </div>
      <HowItWorks startingPoint={data.startingPoint} countedFrom={data.countedFrom} />
    </>
  );
}

/**
 * Status financeiro (ADR 0028, layout A): quanto sobra — ou falta — no fim do mês corrente,
 * somando o saldo que veio, o que já aconteceu e o que ainda vai cair. Só pessoal e só de
 * leitura; tudo pronto da API (`/api/dashboard/balance-status`).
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
        lead="Quanto sobra — ou falta — no fim do mês, somando o que você já lançou e o que ainda vai cair."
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
