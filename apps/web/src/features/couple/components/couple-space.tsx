import {
  DEFAULT_HOUSEHOLD_LAYOUT,
  widgetAllowedSizes,
  type HouseholdBalanceDto,
  type HouseholdSummaryDto,
  type HouseholdWidgetId,
  type MeResponse,
  type SettlementDto,
  type TransactionDto,
  type WidgetSize,
} from '@repo/shared';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeftRight, Plus, RotateCw, ShieldCheck, Trash2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { ChartFrame } from '@/components/charts/chart-frame';
import { futureSummary, isFuture, monthCell } from '@/components/charts/future-months';
import {
  MemberCategoryBars,
  MemberMonthlyBars,
  type MemberSeries,
} from '@/components/charts/member-charts';
import { DashboardBoard } from '@/components/dashboard/dashboard-board';
import { EditPanelButton } from '@/components/dashboard/edit-panel-button';
import {
  MonthDaysBlock,
  MonthHighlightsBlock,
  MonthPaceBlock,
  PaidByWeekBlock,
} from '@/components/dashboard/month-blocks';
import { useDashboardEditor } from '@/components/dashboard/use-dashboard-editor';
import { FutureMonthNotice } from '@/components/layout/future-month-notice';
import { MonthStepper } from '@/components/layout/month-select';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { IconButton } from '@/components/ui/icon-button';
import { KpiStrip } from '@/components/ui/kpi-stat';
import { MoneyText } from '@/components/ui/money-text';
import { SectionBlock } from '@/components/ui/section-header';
import { Select } from '@/components/ui/select';
import { Skeleton, SkeletonKpi } from '@/components/ui/skeleton';
import { blockActionClass, textLinkClass } from '@/components/ui/text-link';
import { toast } from '@/components/ui/toast';
import { categoriesOfKind, categoriesQueryOptions } from '@/lib/api/categories';
import { queryRoots } from '@/lib/api/keys';
import { dailyQueryOptions } from '@/lib/api/dashboard-month';
import { useMonthRange } from '@/lib/api/month-range';
import { transactionsInfiniteOptions } from '@/lib/api/transactions';
import { errorMessage } from '@/lib/api-client';
import { HOUSEHOLD_COLUMNS, type BlockMeta } from '@/lib/dashboard-layout/layout';
import type { FinanceContext } from '@/lib/finance-context';
import {
  addMonths,
  civilDateOf,
  formatDateShort,
  formatMoney,
  formatMonthAxis,
  formatMonthTitle,
  formatPercent,
  monthOf,
  monthRange,
} from '@/lib/format';
import { MIN_MONTHS_FOR_SERIES, trimLeadingMonths } from '@/lib/series';
import { formatGreeting } from '@/lib/greeting';
import {
  byJoinOrder,
  findMember,
  memberDotClass,
  memberName,
  memberOrder,
  paidByText,
  type MemberLike,
} from '@/lib/members';
import { partnerNameOf } from '@/lib/session';
import { cn } from '@/lib/utils';
import { openLaunch } from '@/stores/launch-store';
import {
  balanceQueryOptions,
  deleteSettlement,
  householdKeys,
  settlementsQueryOptions,
  spendingByMemberQueryOptions,
  type PendingBalance,
} from '../api/household';
import { balanceSentence } from '../lib/balance';
import { InvitePanel, MembersPanel } from './members-panel';
import { PersonTransactions } from './person-transactions';
import { SettleDialog } from './settle-dialog';

export type CouplePeriod = 1 | 3 | 6 | 12;

export const COUPLE_PERIODS: readonly { value: CouplePeriod; label: string }[] = [
  { value: 1, label: 'Só o mês escolhido' },
  { value: 3, label: 'Últimos 3 meses' },
  { value: 6, label: 'Últimos 6 meses' },
  { value: 12, label: 'Últimos 12 meses' },
];

const ALL = 'todas';

/**
 * Blocos do painel do casal (ordem = padrão; Fase 5). "Saldo do acerto" fica fixo no topo e
 * Membros/"Sair do casal" fixos no fim — não entram no layout. Só Metade ou Inteira.
 */
const COUPLE_BLOCK_TEXT: Readonly<
  Record<HouseholdWidgetId, { title: string; description: string }>
> = {
  'household-summary': { title: 'Resumo do casal', description: 'Total e quanto cada um pagou' },
  'household-pace': {
    title: 'Ritmo do casal',
    description: 'Gasto do casal somado dia a dia e a estimativa do fim do mês',
  },
  'paid-by-month': {
    title: 'Quem pagou, mês a mês',
    description: 'Quanto cada pessoa pagou em cada mês (no 1º mês, por semana)',
  },
  'household-days': {
    title: 'Dias do casal',
    description: 'Calendário com quanto o casal gastou em cada dia',
  },
  'household-highlights': {
    title: 'Destaques do casal',
    description: 'Estimativa, maior despesa e categoria que mais pesou',
  },
  'recent-household-expenses': {
    title: 'Últimas despesas do casal',
    description: 'Quem pagou cada uma',
  },
  'household-by-category': { title: 'Por categoria', description: 'Total do casal por categoria' },
  settlements: { title: 'Acertos', description: 'Transferências entre vocês' },
};

/**
 * Catálogo do painel do casal na ordem e largura do padrão do contrato
 * (`DEFAULT_HOUSEHOLD_LAYOUT`, Fase 7: Resumo · Ritmo + Quem pagou · Dias + Destaques · Últimas
 * despesas + Por categoria · Acertos). Só Metade ou Inteira.
 */
export const coupleCatalog: readonly BlockMeta<HouseholdWidgetId>[] = DEFAULT_HOUSEHOLD_LAYOUT.map(
  (d) => ({
    id: d.id,
    ...COUPLE_BLOCK_TEXT[d.id],
    sizes: widgetAllowedSizes[d.id],
    defaultSize: d.size,
    defaultVisible: d.visible,
  }),
);

export const COUPLE_SIZE_LABELS: Readonly<Record<WidgetSize, string>> = {
  sm: 'Pequeno',
  md: 'Metade',
  lg: 'Inteira',
};

export interface CoupleSpaceProps {
  me: MeResponse;
  household: HouseholdSummaryDto;
  now: Date;
  month: string;
  currentMonth: string;
  onMonthChange: (month: string) => void;
  period: CouplePeriod;
  onPeriodChange: (period: CouplePeriod) => void;
  categoryId: string | undefined;
  onCategoryChange: (id: string | undefined) => void;
  scopeTabs?: ReactNode;
}

function capitalize(s: string): string {
  return s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1);
}

function BlockError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 py-4">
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
 * Espaço do casal (v2, p. 5): saldo do acerto (fixo no topo), blocos editáveis por pessoa
 * (Fase 5: cada um arruma o seu) e Membros/"Sair do casal" fixos no fim. Só dados do casal.
 */
export function CoupleSpace(props: CoupleSpaceProps) {
  const {
    me,
    household,
    now,
    month,
    currentMonth,
    onMonthChange,
    period,
    onPeriodChange,
    categoryId,
    onCategoryChange,
    scopeTabs,
  } = props;
  const hid = household.id;
  const ctx: FinanceContext = { kind: 'household', householdId: hid };
  const today = civilDateOf(now);
  const members = byJoinOrder(household.members);
  const createdMonth = members[0] ? monthOf(civilDateOf(new Date(members[0].joinedAt))) : undefined;
  const activeMembers = members.filter((m) => !m.former);
  const n = period;
  const fromMonth = addMonths(month, -(n - 1));
  const periodLabel =
    n === 1 ? formatMonthTitle(month) : `${formatMonthAxis(fromMonth)} a ${formatMonthAxis(month)}`;
  const range = { from: monthRange(fromMonth).from, to: monthRange(month).to };

  const [settle, setSettle] = useState<{
    open: boolean;
    suggestion?: { fromUserId: string; amountCents: number };
  }>({
    open: false,
  });
  const [person, setPerson] = useState<MemberLike | undefined>(undefined);

  const balance = useQuery(balanceQueryOptions(hid));
  const categories = useQuery(categoriesQueryOptions(ctx));
  // Meses futuros do seletor: só das despesas do casal (nada pessoal de ninguém — ADR 0024).
  const monthBounds = useMonthRange({ context: 'household', householdId: hid });
  const maxMonth = monthBounds?.maxSelectableMonth;
  // Mesma query do resumo (cache compartilhado): o último mês diz se o escolhido é futuro.
  const selected = useQuery(
    spendingByMemberQueryOptions(hid, {
      from: fromMonth,
      to: month,
      ...(categoryId ? { categoryId } : {}),
    }),
  );
  const isFutureMonth = selected.data?.byMonth.at(-1)?.monthStatus === 'future';
  const { editor, headingRef, editButtonRef } = useDashboardEditor({
    ctx,
    catalog: coupleCatalog,
    scopeLabel: 'do casal',
  });
  const partner = partnerNameOf(me);
  const navigate = useNavigate();

  // Saldo pendente de quem vê (dados da API): bloqueia "Sair do casal" antes de tentar.
  const b0 = balance.data;
  const viewerPending: PendingBalance | undefined =
    b0 && b0.status === 'owed' && b0.viewerRole !== 'none'
      ? {
          amountCents: b0.amountCents,
          direction: b0.viewerRole === 'debtor' ? 'you_owe' : 'owed_to_you',
          counterpartUserId: b0.viewerRole === 'debtor' ? b0.creditorUserId : b0.debtorUserId,
        }
      : undefined;

  const openSettle = (pending?: PendingBalance) => {
    const b = balance.data;
    if (pending) {
      const self = me.id;
      setSettle({
        open: true,
        suggestion: {
          fromUserId: pending.direction === 'you_owe' ? self : (pending.counterpartUserId ?? self),
          amountCents: pending.amountCents,
        },
      });
      return;
    }
    setSettle({
      open: true,
      ...(b && b.status === 'owed' && b.debtorUserId
        ? { suggestion: { fromUserId: b.debtorUserId, amountCents: b.amountCents } }
        : {}),
    });
  };

  // "você pagou" / "Laura pagou" nas listas dos blocos do mês (do ponto de vista de quem vê).
  const payerText = (t: TransactionDto) =>
    paidByText(findMember(household.members, t.paidByUserId));
  const memberSeries = members.map((m) => ({
    userId: m.userId,
    label: memberName(m),
    order: memberOrder(m),
    former: m.former,
  }));

  const spendingProps: SpendingProps = {
    householdId: hid,
    month,
    fromMonth,
    periodLabel,
    categoryId,
    createdMonth,
    future: isFutureMonth,
  };

  const renderBlock = (id: HouseholdWidgetId): ReactNode => {
    switch (id) {
      case 'household-summary':
        return <HouseholdSummaryBlock {...spendingProps} onPerson={setPerson} />;
      case 'paid-by-month':
        return <PaidByMonthBlock {...spendingProps} memberSeries={memberSeries} />;
      case 'household-pace':
        return <MonthPaceBlock ctx={ctx} month={month} variant="household" size="md" compare />;
      case 'household-days':
        return <MonthDaysBlock ctx={ctx} month={month} variant="household" payerText={payerText} />;
      case 'household-highlights':
        return (
          <MonthHighlightsBlock ctx={ctx} month={month} variant="household" payerText={payerText} />
        );
      case 'household-by-category':
        return <ByCategoryBlock {...spendingProps} />;
      case 'recent-household-expenses':
        return (
          <LatestExpenses
            householdId={hid}
            members={household.members}
            month={month}
            today={today}
            future={isFutureMonth}
          />
        );
      case 'settlements':
        return <SettlementsBlock householdId={hid} members={members} />;
    }
  };

  const monthTitle = capitalize(formatMonthTitle(month));

  return (
    <>
      <DashboardBoard
        editor={editor}
        headingRef={headingRef}
        columns={HOUSEHOLD_COLUMNS}
        sizeLabels={COUPLE_SIZE_LABELS}
        renderBlock={renderBlock}
        edit={{
          overline: `${monthTitle} · Casal · modo edição`,
          title: 'Editar painel do casal',
          scopeName: 'Casal',
          note: (
            <p className="flex items-start gap-2">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {partner
                ? `Esta arrumação é só sua: o painel de ${partner} continua como está.`
                : 'Esta arrumação é só sua: quem entrar no casal arruma o próprio painel.'}
            </p>
          ),
          mobileNote: (
            <p className="flex items-start gap-2">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {partner
                ? `Só muda o que você vê. ${partner} mantém o próprio painel.`
                : 'Só muda o que você vê.'}
            </p>
          ),
        }}
        header={
          // Mobile (v2): saudação → abas Pessoal/Casal → filtros; desktop: filtros à direita.
          <div className="flex flex-col gap-4 desktop:grid desktop:grid-cols-[minmax(0,1fr)_auto] desktop:items-end desktop:gap-6">
            <div className="min-w-0">
              <p className="text-overline text-text-subtle uppercase">
                {formatGreeting(me.displayName, now)} · {monthTitle}
              </p>
              <h1 className="mt-1 font-display text-display text-text opsz-display">
                Espaço do casal
              </h1>
              <p className="mt-2 flex items-start gap-2 text-body-sm text-text-subtle">
                <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                Aqui aparecem só as despesas do casal. Seus gastos pessoais continuam só seus.
              </p>
            </div>
            <div
              role="group"
              aria-label="Filtros do casal"
              className="order-3 grid grid-cols-[minmax(0,1fr)_auto] gap-3 tablet:flex tablet:flex-wrap tablet:items-end desktop:order-none desktop:justify-end"
            >
              <MonthStepper
                value={month}
                currentMonth={currentMonth}
                maxMonth={maxMonth}
                minMonth={monthBounds?.firstMonth}
                onValueChange={onMonthChange}
                className="min-w-0"
                selectClassName="tablet:w-52 tablet:flex-none"
              />
              <EditPanelButton
                onClick={editor.start}
                buttonRef={editButtonRef}
                className="tablet:order-first"
              />
              <Select
                label="Período"
                labelHidden
                options={COUPLE_PERIODS.map((p) => ({ value: String(p.value), label: p.label }))}
                value={String(period)}
                onValueChange={(v) => {
                  const found = COUPLE_PERIODS.find((p) => String(p.value) === v);
                  if (found) onPeriodChange(found.value);
                }}
                className="col-span-2 tablet:w-44"
              />
              <Select
                label="Categoria"
                labelHidden
                options={[
                  { value: ALL, label: 'Todas as categorias' },
                  ...categoriesOfKind(categories.data ?? [], 'expense').map((c) => ({
                    value: c.id,
                    label: c.name,
                  })),
                ]}
                value={categoryId ?? ALL}
                onValueChange={(v) => {
                  onCategoryChange(v === ALL ? undefined : v);
                }}
                className="col-span-2 tablet:w-48"
              />
            </div>
            {scopeTabs ? <div className="order-2 desktop:hidden">{scopeTabs}</div> : null}
          </div>
        }
        before={
          <>
            {isFutureMonth ? (
              <FutureMonthNotice
                currentMonth={currentMonth}
                onGoToCurrent={() => {
                  onMonthChange(currentMonth);
                }}
              />
            ) : null}
            {activeMembers.length < 2 ? (
              <SectionBlock
                title="Convide quem vai dividir com você"
                subtitle="O casal ainda tem só você"
              >
                <InvitePanel householdId={hid} prominent />
              </SectionBlock>
            ) : null}
          </>
        }
        pinnedTop={{
          title: 'Saldo do acerto',
          content: (
            <BalanceBlock
              balance={balance}
              today={today}
              otherMonth={month !== currentMonth}
              canSettle={activeMembers.length >= 2}
              onSettle={() => {
                openSettle();
              }}
            />
          ),
        }}
        after={
          <MembersPanel
            household={household}
            onSettle={openSettle}
            onOpenPurchase={(p) => {
              void navigate({
                to: '.',
                search: (prev) =>
                  p.installmentGroupId
                    ? { ...prev, compra: p.installmentGroupId, parcela: undefined }
                    : { ...prev, lancamento: p.transactionId },
              });
            }}
            {...(viewerPending ? { pendingBalance: viewerPending } : {})}
          />
        }
      />

      <SettleDialog
        open={settle.open}
        onOpenChange={(open) => {
          setSettle((s) => ({ ...s, open }));
        }}
        householdId={hid}
        members={activeMembers}
        suggestion={settle.suggestion}
        today={today}
      />
      <PersonTransactions
        householdId={hid}
        person={person}
        onClose={() => {
          setPerson(undefined);
        }}
        period={{ ...range, label: periodLabel }}
        categoryId={categoryId}
        members={household.members}
      />
    </>
  );
}

// ─── Saldo ──────────────────────────────────────────────────────────────────────────────

function BalanceBlock({
  balance,
  today,
  otherMonth,
  canSettle,
  onSettle,
}: {
  balance: UseQueryResult<HouseholdBalanceDto>;
  /** Hoje (dia civil): o saldo conta só despesas até hoje (ADR 0024). */
  today: string;
  /** Outro mês escolhido no seletor: o saldo não muda com ele. */
  otherMonth: boolean;
  canSettle: boolean;
  onSettle: () => void;
}) {
  const titleId = useId();
  const b = balance.data;
  const sentence = b ? balanceSentence(b, formatMoney) : undefined;
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rule-t pt-3 pb-4 hairline-b dark:bg-surface dark:px-6"
    >
      <h2 id={titleId} className="text-overline text-text-subtle uppercase">
        Saldo do acerto
      </h2>
      {balance.isPending ? (
        <div role="status">
          <span className="sr-only">Carregando o saldo…</span>
          <Skeleton className="h-8 w-72 max-w-full" />
        </div>
      ) : balance.isError || !sentence ? (
        <BlockError
          message="Não foi possível carregar o saldo."
          onRetry={() => void balance.refetch()}
        />
      ) : (
        <div className="flex flex-col gap-3 desktop:flex-row desktop:items-end desktop:justify-between">
          <div>
            <p
              className="font-display text-title text-text opsz-display"
              data-testid="balance-sentence"
            >
              {sentence.kind === 'settled' ? (
                sentence.text
              ) : (
                <>
                  {sentence.before}{' '}
                  {/* Cor do texto, em negrito: a cor de destaque podia parecer a de um membro. */}
                  <strong
                    className="font-sans font-semibold text-text tabular-nums"
                    data-testid="balance-amount"
                  >
                    {formatMoney(sentence.amountCents ?? 0)}
                  </strong>{' '}
                  {sentence.after}
                </>
              )}
            </p>
            <p className="mt-1 text-body-sm text-text-subtle">
              {b?.since
                ? `Desde ${formatDateShort(civilDateOf(new Date(b.since)))} até hoje (${formatDateShort(today)}), já descontados os acertos registrados.`
                : `Acumulado até hoje (${formatDateShort(today)}), já descontados os acertos registrados.`}{' '}
              {otherMonth
                ? 'Não muda com o mês escolhido.'
                : 'Parcelas futuras entram no dia de cada uma.'}
            </p>
          </div>
          {canSettle ? (
            <Button
              size="lg"
              variant={sentence.kind === 'owed' ? 'primary' : 'secondary'}
              icon={<ArrowLeftRight aria-hidden="true" />}
              onClick={onSettle}
              className="w-full tablet:w-auto"
            >
              Registrar acerto
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}

// ─── Gastos por pessoa ─────────────────────────────────────────────────────────────────

interface SpendingProps {
  /** Mês de criação do casal (`YYYY-MM`): antes disso não há "Quem pagou" (§16). */
  createdMonth: string | undefined;
  householdId: string;
  month: string;
  fromMonth: string;
  periodLabel: string;
  categoryId: string | undefined;
  /** O mês escolhido é futuro (`monthStatus` da API): só o que já foi lançado. */
  future: boolean;
}

const legendOf = (s: readonly MemberSeries[]) =>
  s.map((m) => ({
    label: m.label,
    color: m.order === 1 ? 'var(--color-member-a)' : 'var(--color-member-b)',
    shape: 'square' as const,
  }));

const seriesOf = (members: readonly (MemberLike & { paidCents: number })[]): MemberSeries[] =>
  byJoinOrder(members)
    .filter((m) => !m.former || m.paidCents > 0)
    .map((m) => ({ userId: m.userId, label: memberName(m), order: memberOrder(m) }));

/** Gastos por pessoa no período (KPIs e por categoria): mesma query nos dois blocos. */
function useSpending({ householdId, month, fromMonth, categoryId }: SpendingProps) {
  const params = { from: fromMonth, to: month, ...(categoryId ? { categoryId } : {}) };
  return useQuery(spendingByMemberQueryOptions(householdId, params));
}

/** Resumo do casal: total do período e quanto cada um pagou (cor fixa + nome). */
function HouseholdSummaryBlock(props: SpendingProps & { onPerson: (m: MemberLike) => void }) {
  const { periodLabel, onPerson, future, month, fromMonth } = props;
  const single = month === fromMonth;
  const spending = useSpending(props);
  const daily = useQuery({
    ...dailyQueryOptions({ kind: 'household', householdId: props.householdId }, month),
    enabled: single && !props.categoryId,
  });
  const perDay = single && !props.categoryId ? daily.data?.averageDailyExpenseCents : null;
  const data = spending.data;
  const empty = data?.count === 0;
  return (
    <div className="flex flex-col gap-8 desktop:gap-10">
      {spending.isError ? (
        <KpiStrip aria-label="Gastos do casal">
          <BlockError
            message="Não foi possível carregar os gastos do casal."
            onRetry={() => void spending.refetch()}
          />
        </KpiStrip>
      ) : (
        <KpiStrip aria-label="Gastos do casal" className="desktop:grid-cols-3">
          {data ? (
            <dl className="flex min-w-0 flex-col gap-1">
              <dt className="text-overline text-text-subtle uppercase">
                Gastos do casal · {future && single ? 'já lançados' : periodLabel}
                {future && !single ? ' · já lançados' : ''}
              </dt>
              <dd className="font-sans text-kpi text-text tabular-nums opsz-kpi">
                <MoneyText cents={data.totalCents} />
              </dd>
              <dd className="text-body-sm text-text-subtle">
                {data.count === 1 ? '1 despesa' : `${String(data.count)} despesas`}
                {perDay != null && data.count > 0 ? ` · ${formatMoney(perDay)} por dia` : ''}
              </dd>
            </dl>
          ) : (
            <SkeletonKpi label="Carregando gastos do casal" />
          )}
          {data
            ? byJoinOrder(data.members)
                .filter((m) => !m.former || m.paidCents > 0)
                .map((m) => (
                  <dl key={m.userId} className="flex min-w-0 flex-col gap-1">
                    <dt className="inline-flex items-center gap-1.5 text-overline text-text-subtle uppercase">
                      <span
                        aria-hidden="true"
                        className={cn(
                          'size-2 shrink-0 rounded-full',
                          memberDotClass[memberOrder(m)],
                        )}
                      />
                      {m.isCurrentUser ? 'Você pagou' : `${memberName(m)} pagou`}
                    </dt>
                    <dd className="font-sans text-kpi text-text tabular-nums opsz-kpi">
                      <MoneyText cents={m.paidCents} />
                    </dd>
                    <dd className="flex flex-wrap items-baseline gap-x-3 text-body-sm text-text-subtle">
                      <span>{formatPercent(m.share)} do total</span>
                      <button
                        type="button"
                        className={textLinkClass}
                        aria-label={`ver despesas pagas por ${m.isCurrentUser ? 'você' : memberName(m)}`}
                        onClick={() => {
                          onPerson(m);
                        }}
                      >
                        ver despesas
                      </button>
                    </dd>
                  </dl>
                ))
            : [1, 2].map((i) => <SkeletonKpi key={i} label="Carregando" />)}
        </KpiStrip>
      )}

      {empty ? (
        <EmptyState
          title="Nenhuma despesa do casal no período"
          description="Lance uma despesa no casal (diga quem pagou) e ela aparece aqui para os dois."
          action={
            <Button
              icon={<Plus aria-hidden="true" />}
              onClick={() => {
                openLaunch({ type: 'expense', scope: 'couple' });
              }}
            >
              Lançar o primeiro gasto
            </Button>
          }
        />
      ) : null}
    </div>
  );
}

/** Quem pagou, mês a mês (6 meses no mínimo, a partir do 1º mês com despesa). */
function PaidByMonthBlock({
  householdId,
  month,
  fromMonth,
  categoryId,
  createdMonth,
  memberSeries,
}: SpendingProps & {
  memberSeries: readonly { userId: string; label: string; order: 1 | 2; former: boolean }[];
}) {
  const chartFrom = addMonths(month, -5) < fromMonth ? addMonths(month, -5) : fromMonth;
  const monthly = useQuery(
    spendingByMemberQueryOptions(householdId, {
      from: chartFrom,
      to: month,
      ...(categoryId ? { categoryId } : {}),
    }),
  );
  const monthlySeries = seriesOf(monthly.data?.members ?? []);
  // Começa no 1º mês com despesa (e nunca antes da criação do casal): meses sem conta não são zero.
  const months = trimLeadingMonths(
    monthly.data?.byMonth ?? [],
    (m) => m.totalCents > 0,
    createdMonth,
  ).map((m) => ({
    month: m.month,
    monthStatus: m.monthStatus,
    paid: Object.fromEntries(m.members.map((x) => [x.userId, x.paidCents])),
  }));
  const reachesFuture = months.some(isFuture);
  // 1º mês (só o mês escolhido tem despesa): "Quem pagou, semana a semana" (Fase 7).
  if (monthly.isSuccess && months.length === 1 && months[0]?.month === month) {
    return (
      <PaidByWeekBlock
        ctx={{ kind: 'household', householdId }}
        month={month}
        members={memberSeries}
      />
    );
  }
  return (
    <ChartFrame
      title="Quem pagou, mês a mês"
      subtitle={
        months[0] && months.length >= MIN_MONTHS_FOR_SERIES
          ? `${formatMonthAxis(months[0].month)} a ${formatMonthAxis(month)}`
          : 'Mês a mês'
      }
      summary={
        months.length
          ? `Despesas do casal pagas por cada pessoa em ${String(months.length)} meses.${reachesFuture ? ` ${futureSummary(months)} Barras hachuradas nos meses futuros.` : ''}`
          : 'Quem pagou as despesas do casal a cada mês.'
      }
      skeleton="bars"
      legendPlacement="bottom"
      legend={[
        ...legendOf(monthlySeries),
        ...(reachesFuture
          ? [
              {
                label: 'Já lançado (mês futuro)',
                color: 'var(--color-text-subtle)',
                shape: 'hatch' as const,
              },
            ]
          : []),
      ]}
      state={
        monthly.isPending
          ? 'loading'
          : monthly.isError
            ? 'error'
            : months.length < MIN_MONTHS_FOR_SERIES
              ? 'empty'
              : 'ready'
      }
      onRetry={() => void monthly.refetch()}
      empty={
        months.length === 0
          ? {
              title: 'Sem despesas do casal ainda',
              description:
                'Assim que houver lançamentos, você vai ver quem pagou o quê a cada mês neste espaço.',
            }
          : {
              title: 'A evolução aparece a partir do segundo mês',
              description: `Por enquanto há despesas do casal só em ${formatMonthTitle(months[0]?.month ?? month)}.`,
            }
      }
      table={
        <DataTable
          caption="Quem pagou, mês a mês"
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
            ...monthlySeries.map((s, i) => ({
              id: s.userId,
              header: s.label,
              align: 'right' as const,
              cell: (m: (typeof months)[number]) => <MoneyText cents={m.paid[s.userId] ?? 0} />,
              mobile: i === 0 ? ('secondary' as const) : ('value' as const),
            })),
          ]}
        />
      }
    >
      <MemberMonthlyBars data={months} members={monthlySeries} />
    </ChartFrame>
  );
}

/** Por categoria: total do casal e quanto cada um pagou. */
function ByCategoryBlock(props: SpendingProps) {
  const spending = useSpending(props);
  const data = spending.data;
  const series = seriesOf(data?.members ?? []);
  const catItems = (data?.byCategory ?? []).map((c) => ({
    id: c.category.id,
    name: c.category.name,
    totalCents: c.totalCents,
    paid: Object.fromEntries(c.members.map((m) => [m.userId, m.paidCents])),
  }));
  return (
    <ChartFrame
      title="Por categoria"
      subtitle="Total do casal e quanto cada um pagou"
      summary={
        catItems[0]
          ? `${catItems[0].name} é a maior categoria do casal no período (${formatMoney(catItems[0].totalCents)}).`
          : 'Despesas do casal por categoria e por pessoa.'
      }
      skeleton="hbars"
      legendPlacement="bottom"
      legend={legendOf(series)}
      state={
        spending.isPending
          ? 'loading'
          : spending.isError
            ? 'error'
            : catItems.length === 0
              ? 'empty'
              : 'ready'
      }
      onRetry={() => void spending.refetch()}
      empty={{
        title: 'Nenhuma categoria no período',
        description:
          'Assim que houver lançamentos, você vai ver os gastos do casal por categoria e por pessoa neste espaço.',
      }}
      table={
        <DataTable
          caption="Despesas do casal por categoria e pessoa"
          captionHidden
          rows={catItems}
          getRowId={(c) => c.id}
          columns={[
            { id: 'name', header: 'Categoria', cell: (c) => c.name, mobile: 'primary' },
            ...series.map((s) => ({
              id: s.userId,
              header: s.label,
              align: 'right' as const,
              cell: (c: (typeof catItems)[number]) => <MoneyText cents={c.paid[s.userId] ?? 0} />,
              mobile: 'secondary' as const,
            })),
            {
              id: 'total',
              header: 'Total',
              align: 'right',
              cell: (c) => <MoneyText cents={c.totalCents} />,
              mobile: 'value',
            },
          ]}
        />
      }
    >
      <MemberCategoryBars items={catItems} members={series} />
    </ChartFrame>
  );
}

// ─── Acertos e últimas despesas ────────────────────────────────────────────────────────

function SettlementsBlock({
  householdId,
  members,
}: {
  householdId: string;
  members: readonly MemberLike[];
}) {
  const queryClient = useQueryClient();
  const q = useQuery(settlementsQueryOptions(householdId));
  const [deleting, setDeleting] = useState<SettlementDto | null>(null);
  const remove = useMutation({
    mutationFn: (s: SettlementDto) => deleteSettlement(householdId, s.id),
    onMutate: async (s) => {
      await queryClient.cancelQueries({ queryKey: householdKeys.settlements(householdId) });
      const previous = queryClient.getQueryData<SettlementDto[]>(
        householdKeys.settlements(householdId),
      );
      queryClient.setQueryData<SettlementDto[]>(householdKeys.settlements(householdId), (list) =>
        list?.filter((x) => x.id !== s.id),
      );
      return { previous };
    },
    onError: (error, _s, context) => {
      queryClient.setQueryData(householdKeys.settlements(householdId), context?.previous);
      toast({
        tone: 'error',
        title: 'Não foi possível excluir o acerto',
        description: errorMessage(error),
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryRoots.household }),
  });
  const name = (id: string) => {
    const n = memberName(findMember(members, id));
    return n === 'Você' ? 'você' : n;
  };
  const items = q.data ?? [];
  return (
    <SectionBlock title="Acertos" subtitle="Não contam como gasto">
      {q.isPending ? (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Carregando acertos…</span>
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-full" />
        </div>
      ) : q.isError ? (
        <BlockError
          message="Não foi possível carregar os acertos."
          onRetry={() => void q.refetch()}
        />
      ) : items.length === 0 ? (
        <p className="py-2 text-body text-text-subtle">Nenhum acerto registrado ainda.</p>
      ) : (
        <ul className="flex flex-col">
          {items.map((s) => (
            <li
              key={s.id}
              className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 py-1.5 hairline-b tablet:grid-cols-[3.5rem_minmax(0,1fr)_auto_auto]"
            >
              {/* < 640px: linha 1 "Laura → você" + valor; linha 2 data · observação (sem cortar). */}
              <span className="hidden text-body-sm text-text-subtle tabular-nums tablet:inline">
                {formatDateShort(s.settledOn)}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="inline-flex items-center gap-1.5 text-body text-text">
                  <ArrowLeftRight aria-hidden="true" className="size-4 shrink-0 text-text-subtle" />
                  <span>
                    {capitalize(name(s.fromUserId))} → {name(s.toUserId)}
                  </span>
                </span>
                <span className="text-body-sm text-text-subtle">
                  <span className="tabular-nums tablet:hidden">
                    {formatDateShort(s.settledOn)}
                    {s.note ? ' · ' : ''}
                  </span>
                  {s.note}
                </span>
              </span>
              <MoneyText cents={s.amountCents} className="text-body text-text" />
              <IconButton
                label={`Excluir acerto de ${formatDateShort(s.settledOn)}, ${formatMoney(s.amountCents)}`}
                icon={<Trash2 />}
                onClick={() => {
                  setDeleting(s);
                }}
              />
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => {
          if (!o) setDeleting(null);
        }}
        title="Excluir acerto?"
        description="O saldo do casal volta a contar este valor como pendente."
        confirmLabel="Excluir acerto"
        onConfirm={() => {
          if (deleting) remove.mutate(deleting);
          setDeleting(null);
        }}
      />
    </SectionBlock>
  );
}

/**
 * Últimas despesas do casal até o fim do mês escolhido (no mês atual, até hoje: parcelas
 * futuras não passam na frente). Num mês futuro, as já lançadas daquele mês.
 */
function LatestExpenses({
  householdId,
  members,
  month,
  today,
  future,
}: {
  householdId: string;
  members: HouseholdSummaryDto['members'];
  month: string;
  today: string;
  future: boolean;
}) {
  const range = monthRange(month);
  const to = range.to > today && !future ? today : range.to;
  const q = useInfiniteQuery(
    transactionsInfiniteOptions(
      { context: 'household', householdId, ...(future ? { from: range.from } : {}), to },
      5,
    ),
  );
  const items = q.data?.pages[0]?.items ?? [];
  const monthLabel = capitalize(formatMonthTitle(month).replace(/ de \d{4}$/, ''));
  return (
    <SectionBlock
      title="Últimas despesas do casal"
      subtitle={future ? `${monthLabel} · já lançadas` : `Até ${formatDateShort(to)}`}
      actions={
        items.length > 0 ? (
          <Link to="/lancamentos" search={{ escopo: 'casal' }} className={blockActionClass}>
            ver todas
          </Link>
        ) : null
      }
    >
      {q.isPending ? (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Carregando despesas…</span>
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-full" />
        </div>
      ) : q.isError ? (
        <BlockError
          message="Não foi possível carregar as despesas."
          onRetry={() => void q.refetch()}
        />
      ) : items.length === 0 ? (
        <p className="py-2 text-body text-text-subtle">
          {future
            ? `Nada lançado no casal em ${formatMonthTitle(month)} ainda.`
            : 'Nenhuma despesa do casal ainda.'}
        </p>
      ) : (
        <ul className="flex flex-col">
          {items.map((t) => {
            const payer = findMember(members, t.paidByUserId);
            return (
              <li
                key={t.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-1.5 hairline-b tablet:grid-cols-[3.5rem_minmax(0,1fr)_auto]"
              >
                {/* < 640px: linha 1 descrição + valor; linha 2 data · quem pagou · categoria. */}
                <span className="hidden text-body-sm text-text-subtle tabular-nums tablet:inline">
                  {formatDateShort(t.occurredOn)}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-body text-text" title={t.description}>
                    {t.description}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-1.5 text-body-sm text-text-subtle">
                    <span className="tabular-nums tablet:hidden">
                      {formatDateShort(t.occurredOn)} ·
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className={cn(
                          'size-2 shrink-0 rounded-full',
                          memberDotClass[memberOrder(payer)],
                        )}
                      />
                      {paidByText(payer)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{t.category.name}</span>
                  </span>
                </span>
                <MoneyText cents={-t.amountCents} tone="semantic" className="text-body" />
              </li>
            );
          })}
        </ul>
      )}
    </SectionBlock>
  );
}
