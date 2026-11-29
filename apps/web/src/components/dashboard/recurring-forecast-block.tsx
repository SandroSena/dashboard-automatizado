import type { RecurringDto, RecurringForecastDto, WidgetSize } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { MoneyText } from '@/components/ui/money-text';
import { SectionBlock } from '@/components/ui/section-header';
import { Skeleton, LoadingStatus } from '@/components/ui/skeleton';
import { blockActionClass } from '@/components/ui/text-link';
import { recurringForecastQueryOptions, recurringListQueryOptions } from '@/lib/api/recurring';
import type { FinanceContext } from '@/lib/finance-context';
import { formatDateShort, formatDayMonth, formatMoney, formatMonthName } from '@/lib/format';
import { BANK_LABEL, PAYMENT_METHOD_LABEL } from '@/lib/labels';
import { findMember, memberDotClass, memberOrder, paysText, type MemberLike } from '@/lib/members';
import { cn } from '@/lib/utils';
import { BlockError, CompactEmpty } from './block-states';

const TITLE = 'Previsto do mês';

type ForecastItem = RecurringForecastDto['items'][number];

export interface RecurringForecastBlockProps {
  /** Pessoal ou o casal (só dados do endpoint desse contexto). */
  ctx: FinanceContext;
  month: string;
  /** Hoje (São Paulo, `AAAA-MM-DD`): a cobrança de hoje aparece como "hoje". */
  today: string;
  size: WidgetSize;
  /**
   * Pessoal com "Com a minha parte do casal" ligado: o casal ativo. O bloco pede
   * `consolidated=true` e mostra também os recorrentes do casal pela parte de quem vê.
   */
  consolidatedHouseholdId?: string | undefined;
  /** Casal: membros (cor e "Você paga"/"Laura paga"). */
  members?: readonly MemberLike[];
}

/** "e mais 1" · "e mais 4" — o resto da lista que não cabe no tamanho do bloco. */
const moreText = (n: number) => `e mais ${String(n)}`;

/**
 * "Previsto do mês" (design §23.3, ADR 0027): o que dos recorrentes ainda vai cair no mês
 * escolhido e como ele termina com eles. Itens, totais, metades e o gasto até agora vêm prontos
 * de `GET /api/dashboard/recurring-forecast`; a lista de recorrentes (cache da aba) só completa a
 * forma de pagamento, quem paga e diz se há algum ativo. O previsto não entra em nenhum outro
 * número do painel. Sem movimento próprio: segue o esmaecer da troca de mês; números não contam.
 */
export function RecurringForecastBlock({
  ctx,
  month,
  today,
  size,
  consolidatedHouseholdId,
  members = [],
}: RecurringForecastBlockProps) {
  const consolidated = ctx.kind === 'personal' && Boolean(consolidatedHouseholdId);
  const couple = ctx.kind === 'household';
  const forecast = useQuery(recurringForecastQueryOptions(ctx, month, consolidated));
  const own = useQuery(recurringListQueryOptions(ctx));
  const shared = useQuery({
    ...recurringListQueryOptions({ kind: 'household', householdId: consolidatedHouseholdId ?? '' }),
    enabled: consolidated,
  });
  const lists = consolidated ? [own, shared] : [own];
  const byId = new Map<string, RecurringDto>(
    lists.flatMap((l) => (l.data?.items ?? []).map((r) => [r.id, r] as const)),
  );
  const listsReady = lists.every((l) => l.isSuccess || l.isError);
  const noneActive = lists.every(
    (l) => l.isSuccess && !l.data.items.some((r) => r.status === 'active'),
  );

  const monthName = formatMonthName(month);
  const scope = couple ? ('casal' as const) : ('pessoal' as const);
  const data = forecast.data;
  const items = data?.items ?? [];
  const future = data?.monthStatus === 'future';
  const subtitle = consolidated
    ? 'Com a sua parte do casal'
    : future
      ? `Recorrentes previstos para ${monthName}`
      : `Recorrentes que ainda vão cair em ${monthName}`;

  const seeAll = (
    <Link
      to="/lancamentos/recorrentes"
      search={{ escopo: scope }}
      className={cn(blockActionClass, 'inline-flex min-h-6 items-center')}
    >
      ver recorrentes
    </Link>
  );

  // Vazios compactos (uma linha + ação), como Orçamentos e Próximas parcelas sem nada.
  if (data && items.length === 0 && listsReady) {
    if (noneActive) {
      return (
        <CompactEmpty
          title={TITLE}
          text="Nenhum gasto recorrente."
          action={
            <Button variant="secondary" size="sm" asChild>
              <Link to="/lancamentos/recorrentes" search={{ escopo: scope, recorrente: 'novo' }}>
                <Plus aria-hidden="true" />
                Criar recorrente
              </Link>
            </Button>
          }
        />
      );
    }
    const text =
      data.monthStatus === 'past'
        ? 'Mês encerrado: os recorrentes já foram lançados.'
        : future
          ? `Nenhum recorrente previsto para ${monthName}.`
          : `Os recorrentes de ${monthName} já foram todos lançados.`;
    return <CompactEmpty title={TITLE} text={text} action={seeAll} />;
  }

  const limit = size === 'sm' ? 3 : 5;
  // No consolidado, cobrança do casal vale pela parte de quem vê (da API).
  const valueOf = (i: ForecastItem) =>
    consolidated && i.context === 'household' ? (i.yourShareCents ?? i.amountCents) : i.amountCents;
  const shown = items.slice(0, limit);
  const rest = items.slice(limit);
  const restCents = rest.reduce((sum, i) => sum + valueOf(i), 0);

  const detailOf = (i: ForecastItem): { node: ReactNode; text: string } => {
    if (i.context === 'household' && consolidated) {
      return { node: 'Casal · Sua parte', text: 'casal, sua parte' };
    }
    const r = byId.get(i.recurringId);
    if (i.context === 'household') {
      if (!r) return { node: null, text: '' };
      const payer = findMember(members, r.paidByUserId);
      const pays = paysText(payer);
      return {
        node: (
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cn('size-2 shrink-0 rounded-full', memberDotClass[memberOrder(payer)])}
            />
            <span className="truncate">{pays}</span>
          </span>
        ),
        text: pays,
      };
    }
    const parts = [
      i.bank ? BANK_LABEL[i.bank] : null,
      r?.paymentMethod ? PAYMENT_METHOD_LABEL[r.paymentMethod] : null,
    ].filter((p): p is string => p !== null);
    return { node: parts.length > 0 ? parts.join(' · ') : null, text: parts.join(', ') };
  };

  return (
    <SectionBlock
      title={TITLE}
      subtitle={subtitle}
      footer={forecast.isSuccess ? seeAll : undefined}
    >
      {forecast.isPending || (data && items.length === 0) ? (
        <ForecastSkeleton />
      ) : forecast.isError || !data ? (
        <BlockError
          message="Não foi possível carregar o previsto do mês."
          onRetry={() => void forecast.refetch()}
        />
      ) : (
        <>
          <div className="@container">
            {/* Subgrid: rótulo, valor, conta e "Sua metade" na mesma linha nas duas colunas (o
                rótulo longo quebra em duas linhas sem desalinhar os valores). */}
            <dl className="grid grid-cols-1 gap-x-6 gap-y-1 @min-[24rem]:grid-cols-2">
              <Total
                label="Ainda vai cair"
                cents={data.forecastCents}
                share={couple ? data.yourShare?.forecastCents : undefined}
              />
              <Total
                label="Fim do mês com os recorrentes"
                cents={data.projectedTotalCents}
                share={couple ? data.yourShare?.projectedTotalCents : undefined}
                sum={
                  <>
                    {future ? 'Já lançado' : 'Gasto até agora'}{' '}
                    <MoneyText cents={data.spentSoFarCents} /> +{' '}
                    <MoneyText cents={data.forecastCents} />
                  </>
                }
              />
            </dl>
          </div>
          <ul
            aria-label={
              future
                ? `Recorrentes previstos para ${monthName}`
                : `Recorrentes que ainda vão cair em ${monthName}`
            }
            className="flex flex-col"
          >
            {shown.map((i) => {
              const isToday = i.chargeOn === today;
              const detail = detailOf(i);
              const cents = valueOf(i);
              const spoken = [
                isToday ? `hoje, ${formatDayMonth(i.chargeOn)}` : formatDayMonth(i.chargeOn),
                i.description,
                formatMoney(cents),
                detail.text,
              ]
                .filter(Boolean)
                .join(', ');
              return (
                <li
                  key={`${i.recurringId}-${i.chargeOn}`}
                  className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-x-3 hairline-b py-1.5"
                >
                  <span className="sr-only">{spoken}</span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      'text-body-sm tabular-nums',
                      isToday ? 'font-semibold text-text' : 'text-text-subtle',
                    )}
                  >
                    {isToday ? 'hoje' : formatDateShort(i.chargeOn)}
                  </span>
                  <span aria-hidden="true" className="flex min-w-0 flex-col leading-tight">
                    <span
                      className="line-clamp-2 text-body wrap-break-word text-text desktop:line-clamp-1"
                      title={i.description}
                    >
                      {i.description}
                    </span>
                    {detail.node ? (
                      <span className="flex min-w-0 text-body-sm text-text-subtle">
                        <span className="truncate">{detail.node}</span>
                      </span>
                    ) : null}
                  </span>
                  <MoneyText aria-hidden="true" cents={cents} className="text-body text-text" />
                </li>
              );
            })}
            {rest.length > 0 ? (
              <li className="py-1.5 text-body-sm text-text-subtle tabular-nums">
                {moreText(rest.length)} · <MoneyText cents={restCents} />
              </li>
            ) : null}
          </ul>
        </>
      )}
    </SectionBlock>
  );
}

/** Um total do `dl`: rótulo, valor em `kpi-sm` (cor de texto) e as linhas de apoio. */
function Total({
  label,
  cents,
  share,
  sum,
}: {
  label: string;
  cents: number;
  /** Casal: a parte de quem vê (da API). */
  share?: number | undefined;
  /** A conta escrita ("Gasto até agora R$ A + R$ X"). */
  sum?: ReactNode;
}) {
  return (
    <div className="row-span-4 grid min-w-0 grid-rows-subgrid content-start not-first:mt-3 @min-[24rem]:not-first:mt-0">
      <dt className="self-end text-overline text-text-subtle uppercase">{label}</dt>
      <dd className="font-sans text-kpi-sm text-text tabular-nums opsz-kpi">
        <MoneyText cents={cents} />
      </dd>
      {sum ? (
        <dd className="row-start-3 text-body-sm text-text-subtle tabular-nums">{sum}</dd>
      ) : null}
      {share !== undefined ? (
        <dd className="row-start-4 text-body-sm text-text-subtle tabular-nums">
          Sua metade: <MoneyText cents={share} />
        </dd>
      ) : null}
    </div>
  );
}

/** Carregando: dois números e três linhas (o tempo mínimo vem da troca de mês, §21). */
function ForecastSkeleton() {
  return (
    <LoadingStatus label="Carregando o previsto do mês…" className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-x-6">
        {[0, 1].map((k) => (
          <div key={k} className="flex flex-col gap-2">
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-7 w-4/5" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        {[0, 1, 2].map((k) => (
          <Skeleton key={k} className="h-8 w-full" />
        ))}
      </div>
    </LoadingStatus>
  );
}
