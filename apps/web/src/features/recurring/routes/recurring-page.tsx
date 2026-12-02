import type { RecurringDto } from '@repo/shared';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createLazyRoute, getRouteApi } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MobileScopeTabs, useScope } from '@/app/layouts/app-shell';
import { LaunchesTabs, MobileLaunchesHeader } from '@/components/layout/launches-tabs';
import { PageTitle } from '@/components/layout/page-title';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { KpiStat, KpiStrip } from '@/components/ui/kpi-stat';
import { LoadError } from '@/components/ui/load-error';
import { MoneyText } from '@/components/ui/money-text';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { recurringListQueryOptions, recurringQueryOptions } from '@/lib/api/recurring';
import { errorMessage } from '@/lib/api-client';
import { activeHousehold, contextFor } from '@/lib/finance-context';
import { civilDateOf, formatDateNumeric, formatMoney } from '@/lib/format';
import { findMember, paysText } from '@/lib/members';
import { nextDateText } from '@/lib/recurring-text';
import { meQueryOptions } from '@/lib/session';
import { useRecurringDraftStore } from '@/stores/recurring-draft-store';
import { useCancelRecurring, useCreateRecurring, useUpdateRecurring } from '../api/mutations';
import { CancelRecurringDialog, RecurringDialog } from '../components/recurring-dialogs';
import { byNextOccurrence, notStarted, RecurringList } from '../components/recurring-list';
import type { RecurringSubmit } from '../components/recurring-form';

const route = getRouteApi('/_autenticado/lancamentos/recorrentes');

/** `true` só depois de `ms` com `on` ligado (skeleton não pisca em respostas rápidas). */
function useAfter(on: boolean, ms: number): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) return;
    const t = window.setTimeout(() => {
      setLate(true);
    }, ms);
    return () => {
      window.clearTimeout(t);
    };
  }, [on, ms]);
  return on && late;
}

/** Carregando: a forma das linhas (descrição, quando, valor). */
function ListSkeleton() {
  return (
    <div role="status" aria-live="polite" className="flex flex-col rule-t">
      <span className="sr-only">Carregando recorrentes…</span>
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-4 hairline-b py-3">
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-4 w-24" />
        </div>
      ))}
    </div>
  );
}

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

/**
 * Recorrentes (ADR 0027, opção N2: aba de Lançamentos, segue o Pessoal | Casal do cabeçalho).
 * Topo: "Por mês" e, no casal, "Sua metade" (`summary` da API) e o próximo lançamento. Lista pela próxima
 * cobrança; cancelados recolhidos no fim.
 */
export function RecurringPage() {
  const { data: me } = useSuspenseQuery(meQueryOptions);
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { scope } = useScope();
  const ctx = contextFor(me, scope);
  const couple = ctx.kind === 'household';
  const household = activeHousehold(me);
  const members = household?.members ?? [];
  const today = civilDateOf(new Date());

  const list = useQuery(recurringListQueryOptions(ctx));
  const showSkeleton = useAfter(list.isPending, 300);
  const all = list.data?.items ?? [];
  const summary = list.data?.summary;
  const active = all.filter((r) => r.status === 'active').sort(byNextOccurrence);
  const canceled = all
    .filter((r) => r.status === 'canceled')
    .sort((a, b) => (b.canceledAt ?? '').localeCompare(a.canceledAt ?? ''));
  // Receitas recorrentes (só pessoal): com alguma já valendo, ganham o próprio resumo e o
  // primeiro passa a contar só os gastos. Contagens são só texto; o dinheiro vem do `summary`.
  const monthlyIncome = summary?.monthlyIncomeCents ?? 0;
  const showIncome = !couple && monthlyIncome > 0;
  const counted = showIncome ? active.filter((r) => r.type === 'expense') : active;
  const started = counted.filter((r) => !notStarted(r, today));
  const later = counted.length - started.length;
  const incomeStarted = active.filter((r) => r.type === 'income' && !notStarted(r, today)).length;
  const nextUp = active.find((r) => r.nextOccurrenceOn !== null);

  // Diálogos pela URL: `?recorrente=novo` | `?recorrente=<id>`.
  const target = search.recorrente;
  const editingId = target && target !== 'novo' ? target : undefined;
  const cached = editingId ? all.find((r) => r.id === editingId) : undefined;
  const detail = useQuery({
    ...recurringQueryOptions(editingId ?? ''),
    enabled: Boolean(editingId),
    ...(cached ? { initialData: cached } : {}),
  });
  const [canceling, setCanceling] = useState<RecurringDto | null>(null);
  const draft = useRecurringDraftStore((s) => s.draft);
  const setDraft = useRecurringDraftStore((s) => s.setDraft);

  const create = useCreateRecurring();
  const update = useUpdateRecurring();
  const cancel = useCancelRecurring();

  const setTarget = (recorrente: string | undefined) => {
    void navigate({ search: (prev) => ({ ...prev, recorrente }) });
  };
  const closeDialog = () => {
    setDraft(null);
    setTarget(undefined);
  };

  const submit = async (s: RecurringSubmit) => {
    if (s.kind === 'create') {
      const res = await create.mutateAsync(s.body);
      closeDialog();
      const r = res.recurring;
      toast({
        tone: 'success',
        title: `${r.description} criado`,
        description:
          res.generated.length > 0
            ? `O de hoje já foi lançado (${formatMoney(r.amountCents)}).`
            : r.nextOccurrenceOn
              ? `Próximo lançamento em ${formatDateNumeric(r.nextOccurrenceOn, true)}.`
              : undefined,
      });
      return;
    }
    const previous = detail.data;
    if (!previous) return;
    const res = await update.mutateAsync({ id: s.id, body: s.body, previous });
    closeDialog();
    toast({
      tone: 'success',
      title: 'Recorrente atualizado',
      description:
        res.generated.length > 0
          ? 'O lançamento deste mês já saiu com a mudança.'
          : res.recurring.nextOccurrenceOn
            ? `Vale a partir de ${formatDateNumeric(res.recurring.nextOccurrenceOn, true)}.`
            : undefined,
    });
  };

  // Descrição em até 2 linhas (pode ter 200 caracteres); a data nunca é cortada (break-ui).
  const nextHint = nextUp?.nextOccurrenceOn ? (
    <span className="flex flex-wrap gap-x-1">
      <span title={nextUp.description} className="line-clamp-2 max-w-full min-w-0 break-words">
        {nextUp.description}
      </span>
      <span>
        <span aria-hidden="true">· </span>
        {[
          // Os KPIs são neutros (sem sinal): a palavra diz que o próximo é uma entrada.
          ...(nextUp.type === 'income' ? ['receita'] : []),
          nextDateText(nextUp.nextOccurrenceOn, today),
          ...(couple ? [paysText(findMember(members, nextUp.paidByUserId)).toLowerCase()] : []),
        ].join(' · ')}
      </span>
    </span>
  ) : (
    'Nada programado'
  );

  const newButton = (variant: 'primary' | 'secondary') => (
    <Button
      icon={<Plus aria-hidden="true" />}
      variant={variant}
      onClick={() => {
        setDraft(null);
        setTarget('novo');
      }}
    >
      Novo recorrente
    </Button>
  );

  return (
    <>
      <title>Recorrentes · Finanças</title>
      <PageTitle
        mobileBetween={<MobileLaunchesHeader scopeTabs={<MobileScopeTabs />} />}
        overline={`Lançamentos · ${couple ? 'Casal' : 'Pessoal'}`}
        title="Recorrentes"
        lead={
          couple
            ? 'Despesas do casal com valor fixo, lançadas sozinhas todo mês e divididas meio a meio.'
            : 'Despesas e receitas de valor fixo que o app lança sozinho todo mês, no dia certo.'
        }
        aside={all.length > 0 ? newButton('secondary') : undefined}
      />
      <LaunchesTabs placement="desktop" className="-mt-4" />

      {list.isPending ? (
        showSkeleton ? (
          <ListSkeleton />
        ) : (
          <div aria-busy="true" className="min-h-40" />
        )
      ) : list.isError ? (
        <LoadError
          size="page"
          message="Não foi possível carregar os recorrentes."
          detail={errorMessage(list.error)}
          onRetry={() => void list.refetch()}
        />
      ) : all.length === 0 ? (
        <EmptyState
          title="Nenhum recorrente ainda"
          description={
            couple ? (
              <>
                Cadastre uma despesa do casal que se repete todo mês com o mesmo valor, como o
                aluguel, e o app lança sozinho no dia da cobrança.
              </>
            ) : (
              <>
                Cadastre o que se repete todo mês com o mesmo valor, como aluguel, uma assinatura ou
                um salário fixo, e o app lança sozinho no dia certo.
              </>
            )
          }
          action={
            <div className="flex flex-col items-start gap-3">
              {newButton('primary')}
              <p className="text-body-sm text-text-subtle">
                Ou peça ao Claude:{' '}
                <span className="font-semibold text-text">
                  “Netflix 55,90 todo dia 12 no Nubank”
                </span>
                .
              </p>
            </div>
          }
        />
      ) : (
        <>
          <KpiStrip
            aria-label="Resumo dos recorrentes"
            className={
              showIncome
                ? // 3 tiles abaixo do desktop: o 3º (Próximo lançamento) ocupa as 2 colunas.
                  'max-desktop:[&>*:nth-child(3)]:col-span-2 desktop:max-w-5xl desktop:grid-cols-3'
                : 'desktop:max-w-3xl desktop:grid-cols-2'
            }
          >
            <KpiStat
              label={couple ? 'Por mês, no casal' : showIncome ? 'Gastos por mês' : 'Por mês'}
              value={{ kind: 'money', cents: summary?.monthlyTotalCents ?? 0 }}
              hint={
                started.length === 0 ? (
                  later > 0 ? (
                    `nenhum começou ainda · ${plural(later, 'começa depois', 'começam depois')}`
                  ) : showIncome ? (
                    'nenhum gasto ativo'
                  ) : (
                    'nenhum ativo'
                  )
                ) : couple && summary?.yourShareCents != null ? (
                  // "Sua metade" vem da API (centavo ímpar com quem criou); o valor nunca quebra.
                  <>
                    <span className="whitespace-nowrap">
                      Sua metade: <MoneyText cents={summary.yourShareCents} />
                      {' ·'}
                    </span>{' '}
                    {/* O "·" fica no fim da linha, nunca abrindo a seguinte (360px). */}
                    {[
                      plural(started.length, 'ativo', 'ativos'),
                      ...(later > 0 ? [plural(later, 'começa depois', 'começam depois')] : []),
                    ].join(' · ')}
                  </>
                ) : (
                  [
                    plural(
                      started.length,
                      couple ? 'ativo' : showIncome ? 'gasto ativo' : 'recorrente ativo',
                      couple ? 'ativos' : showIncome ? 'gastos ativos' : 'recorrentes ativos',
                    ),
                    ...(later > 0 ? [plural(later, 'começa depois', 'começam depois')] : []),
                  ].join(' · ')
                )
              }
            />
            {showIncome ? (
              <KpiStat
                label="Receitas por mês"
                value={{ kind: 'money', cents: monthlyIncome }}
                hint={plural(incomeStarted, 'receita ativa', 'receitas ativas')}
              />
            ) : null}
            <KpiStat
              label="Próximo lançamento"
              value={nextUp ? { kind: 'money', cents: nextUp.amountCents } : { kind: 'empty' }}
              hint={nextHint}
            />
          </KpiStrip>
          <RecurringList
            active={active}
            canceled={canceled}
            today={today}
            members={couple ? members : []}
            onOpen={(r) => {
              setTarget(r.id);
            }}
          />
        </>
      )}

      <RecurringDialog
        me={me}
        today={today}
        open={target !== undefined && canceling === null}
        onOpenChange={(o) => {
          if (!o) closeDialog();
        }}
        mode={target === 'novo' ? 'create' : 'edit'}
        recurring={detail.data}
        status={detail.isError ? 'error' : detail.data ? 'success' : 'pending'}
        errorText={detail.isError ? errorMessage(detail.error) : undefined}
        onRetry={() => void detail.refetch()}
        defaultScope={scope}
        draft={target === 'novo' ? draft : null}
        onSubmit={submit}
        onCancelRecurring={(r) => {
          setCanceling(r);
        }}
      />
      <CancelRecurringDialog
        target={canceling}
        onOpenChange={(o) => {
          if (!o) setCanceling(null);
        }}
        onConfirm={(r) => {
          cancel.mutate(r);
          toast({
            title: `${r.description} cancelado`,
            description: 'Os lançamentos já feitos continuam.',
          });
          setCanceling(null);
          closeDialog();
        }}
      />
    </>
  );
}

export const Route = createLazyRoute('/_autenticado/lancamentos/recorrentes')({
  component: RecurringPage,
});
