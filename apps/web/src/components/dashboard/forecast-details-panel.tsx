import type {
  ForecastTransactionItemDto,
  RecurringDto,
  RecurringForecastDetailsDto,
  RecurringForecastDto,
  RecurringForecastItemDto,
} from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Repeat, RotateCw } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CategoryDot } from '@/components/ui/data-table';
import { MoneyText } from '@/components/ui/money-text';
import { SidePanel } from '@/components/ui/side-panel';
import { SkeletonLines } from '@/components/ui/skeleton';
import { textLinkClass } from '@/components/ui/text-link';
import { recurringForecastDetailsQueryOptions } from '@/lib/api/recurring';
import { categoryMarks, markOf, type CategoryMark } from '@/lib/category-marks';
import type { FinanceContext } from '@/lib/finance-context';
import {
  addMonths,
  formatDateShort,
  formatDayMonth,
  formatMoney,
  formatMonthName,
  formatMonthTitle,
  monthOf,
} from '@/lib/format';
import { BANK_LABEL, PAYMENT_METHOD_LABEL } from '@/lib/labels';
import {
  findMember,
  memberDotClass,
  memberOrder,
  paidByText,
  paysText,
  type MemberLike,
} from '@/lib/members';
import { cn } from '@/lib/utils';

type Mode = 'personal' | 'couple' | 'consolidated';
type Totals = Pick<
  RecurringForecastDto,
  'spentSoFarCents' | 'forecastCents' | 'projectedTotalCents' | 'monthStatus'
>;

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "4 parcelas" quando todos os lançados com data são parcelas; senão "4 lançamentos com data". */
function scheduledText(g: RecurringForecastDetailsDto['scheduled']): string {
  const allInstallments = !g.truncated && g.items.every((t) => t.installment !== null);
  return allInstallments
    ? plural(g.count, 'parcela', 'parcelas')
    : plural(g.count, 'lançamento com data', 'lançamentos com data');
}

/** Selo "Previsto" (tracejado = previsto, a mesma linguagem dos gráficos; o texto é o que vale). */
function ForecastTag() {
  return (
    <Badge className="border-[calc(var(--size-hairline-width)*1.5)] border-dashed border-border-input bg-transparent text-text-subtle dark:bg-transparent">
      Previsto
    </Badge>
  );
}

export interface ForecastDetailsPanelProps {
  open: boolean;
  onClose: () => void;
  ctx: FinanceContext;
  month: string;
  today: string;
  consolidated: boolean;
  /** O que o bloco já tem: a conta aparece na hora, enquanto as listas carregam. */
  forecast: RecurringForecastDto;
  /** Recorrentes do(s) contexto(s) (cache do bloco): forma de pagamento e quem paga. */
  recurringById: ReadonlyMap<string, RecurringDto>;
  members: readonly MemberLike[];
  onOpenTransaction: (id: string) => void;
  onOpenRecurring: (id: string) => void;
}

/**
 * "Previsto do mês" — a conta completa (P1 + B1, `opcoes-previsto-detalhes`): o `SidePanel` da
 * "Compra parcelada" com a conta em três linhas (gasto + ainda vai cair = fim do mês) e as duas
 * partes listadas inteiras, cada uma com o subtotal. Tudo vem de
 * `GET /api/dashboard/recurring-forecast/details` (buscado só ao abrir); o front só formata.
 * Sem movimento próprio: só o do painel.
 */
export function ForecastDetailsPanel({
  open,
  onClose,
  ctx,
  month,
  today,
  consolidated,
  forecast,
  recurringById,
  members,
  onOpenTransaction,
  onOpenRecurring,
}: ForecastDetailsPanelProps) {
  const details = useQuery({
    ...recurringForecastDetailsQueryOptions(ctx, month, consolidated),
    enabled: open,
  });
  const d = details.data;
  const mode: Mode = consolidated
    ? 'consolidated'
    : ctx.kind === 'household'
      ? 'couple'
      : 'personal';
  const monthName = formatMonthName(month);
  const future = forecast.monthStatus === 'future';
  const scope = ctx.kind === 'household' ? ('casal' as const) : ('pessoal' as const);
  const totals: Totals = d ?? forecast;
  const share = mode === 'couple' ? (d?.yourShare ?? forecast.yourShare) : null;

  const overline = `Previsto do mês · ${
    mode === 'consolidated' ? 'Com a sua parte do casal' : mode === 'couple' ? 'Casal' : 'Pessoal'
  }`;
  const nextMonth = addMonths(monthOf(today), 1);
  const state = future
    ? month === nextMonth
      ? 'Mês que vem · ainda não começou'
      : 'Ainda não começou'
    : `Em andamento · hoje é ${formatDayMonth(today)}`;

  const launchesSearch = {
    escopo: scope,
    mes: month,
    tipo: 'despesa' as const,
    proximos: 'aberto' as const,
    ...(mode === 'consolidated' ? { contexto: 'todos' as const } : {}),
  };
  const launchesLink = (children: ReactNode, className?: string) => (
    <Link to="/lancamentos" search={launchesSearch} className={className}>
      {children}
    </Link>
  );

  const marks = categoryMarks(
    d ? [...d.spent.items, ...d.scheduled.items, ...d.recurring.items].map((i) => i.category) : [],
  );
  const rowProps = { mode, marks, members, recurringById, today };

  let lists: ReactNode;
  if (details.isError) {
    lists = (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="text-body text-text">Não foi possível carregar os lançamentos.</p>
        <Button
          variant="secondary"
          size="sm"
          icon={<RotateCw aria-hidden="true" />}
          onClick={() => void details.refetch()}
        >
          Tentar de novo
        </Button>
      </div>
    );
  } else if (!d) {
    lists = <SkeletonLines lines={3} label="Carregando os lançamentos do mês…" />;
  } else {
    const spentLabel = future ? 'Já lançado' : 'Gasto até agora';
    const hasScheduled = d.scheduled.count > 0;
    const hasRecurring = d.recurring.count > 0;
    const recurringHint = future
      ? 'O app lança cada um sozinho, no dia.'
      : 'Recorrentes que o app ainda vai lançar este mês, no dia de cada um.';
    const truncatedNote = (shown: number) => (
      <p className="text-body-sm text-text-subtle">
        mostrando os {shown} mais recentes · {launchesLink('Ver em Lançamentos', textLinkClass)}
      </p>
    );

    lists = (
      <>
        <Section
          title={spentLabel}
          summary={
            <>
              {plural(d.spent.count, 'lançamento', 'lançamentos')} ·{' '}
              <MoneyText cents={d.spent.totalCents} />
            </>
          }
          hint={
            d.spent.count === 0
              ? future
                ? `Nada lançado em ${monthName} ainda.`
                : `Nenhuma despesa lançada em ${monthName} até hoje.`
              : future
                ? `Parcelas e lançamentos com data em ${monthName}.`
                : `Despesas lançadas de 1º de ${monthName} até hoje.`
          }
        >
          {d.spent.truncated ? truncatedNote(d.spent.items.length) : null}
          <ExpenseRows
            items={d.spent.items}
            label={`${spentLabel} em ${monthName}`}
            onOpen={onOpenTransaction}
            {...rowProps}
          />
        </Section>

        <Section
          title="Ainda vai cair"
          tag={hasScheduled ? undefined : hasRecurring ? <ForecastTag /> : undefined}
          summary={
            hasScheduled ? (
              <MoneyText cents={d.forecastCents} />
            ) : (
              <>
                {plural(d.recurring.count, 'recorrente', 'recorrentes')} ·{' '}
                <MoneyText cents={d.recurring.totalCents} />
              </>
            )
          }
          hint={
            !hasScheduled && !hasRecurring
              ? `Nada mais vai cair em ${monthName}.`
              : hasScheduled
                ? undefined
                : recurringHint
          }
        >
          {hasScheduled ? (
            <SubSection
              title="Lançados com data depois de hoje"
              summary={
                <>
                  {scheduledText(d.scheduled)} · <MoneyText cents={d.scheduled.totalCents} />
                </>
              }
              hint="Já estão em Lançamentos; entram no gasto quando a data chegar."
            >
              {d.scheduled.truncated ? truncatedNote(d.scheduled.items.length) : null}
              <ExpenseRows
                items={d.scheduled.items}
                label={`Lançados com data depois de hoje em ${monthName}`}
                onOpen={onOpenTransaction}
                {...rowProps}
              />
            </SubSection>
          ) : null}
          {hasScheduled && hasRecurring ? (
            <SubSection
              title="Recorrentes"
              tag={<ForecastTag />}
              summary={
                <>
                  {plural(d.recurring.count, 'recorrente', 'recorrentes')} ·{' '}
                  <MoneyText cents={d.recurring.totalCents} />
                </>
              }
              hint={recurringHint}
            >
              <RecurringRows
                items={d.recurring.items}
                label={`Recorrentes que ainda vão cair em ${monthName}`}
                onOpen={onOpenRecurring}
                {...rowProps}
              />
            </SubSection>
          ) : hasRecurring ? (
            <RecurringRows
              items={d.recurring.items}
              label={`Recorrentes que ainda vão cair em ${monthName}`}
              onOpen={onOpenRecurring}
              {...rowProps}
            />
          ) : null}
        </Section>
      </>
    );
  }

  return (
    <SidePanel
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      overline={overline}
      title={capitalize(formatMonthTitle(month))}
      meta={<p className="text-body-sm text-text-subtle">{state}</p>}
      footer={
        <div className="grid grid-cols-2 gap-2.5 tablet:flex tablet:flex-wrap">
          <Button variant="secondary" className="max-desktop:h-11" asChild>
            {launchesLink('Ver em Lançamentos')}
          </Button>
          <Button variant="secondary" className="max-desktop:h-11" asChild>
            <Link to="/lancamentos/recorrentes" search={{ escopo: scope }}>
              Ver recorrentes
            </Link>
          </Button>
        </div>
      }
    >
      <TheSum
        totals={totals}
        share={share}
        future={future}
        counts={
          d
            ? {
                spent: plural(d.spent.count, 'lançamento', 'lançamentos'),
                forecast: [
                  ...(d.scheduled.count > 0 ? [scheduledText(d.scheduled)] : []),
                  ...(d.recurring.count > 0 || d.scheduled.count === 0
                    ? [plural(d.recurring.count, 'recorrente', 'recorrentes')]
                    : []),
                ].join(' e '),
              }
            : { forecast: plural(forecast.items.length, 'recorrente', 'recorrentes') }
        }
        note={
          mode === 'consolidated' ? 'Itens do casal entram pela sua parte (metade).' : undefined
        }
      />
      {lists}
    </SidePanel>
  );
}

/**
 * A conta em três linhas (tabela: rótulo + valor; no casal, Casal | Sua metade). A régua grossa
 * marca o resultado, como no Status financeiro.
 */
function TheSum({
  totals,
  share,
  future,
  counts,
  note,
}: {
  totals: Totals;
  share: RecurringForecastDto['yourShare'];
  future: boolean;
  counts: { spent?: string; forecast?: string };
  note?: string | undefined;
}) {
  const two = share !== null;
  const rows: {
    sign: string;
    label: string;
    count?: string | undefined;
    cents: number;
    share?: number | undefined;
    total?: boolean;
  }[] = [
    {
      sign: '',
      label: future ? 'Já lançado' : 'Gasto até agora',
      count: counts.spent,
      cents: totals.spentSoFarCents,
      share: share?.spentSoFarCents,
    },
    {
      sign: '+',
      label: 'Ainda vai cair',
      count: counts.forecast,
      cents: totals.forecastCents,
      share: share?.forecastCents,
    },
    {
      sign: '=',
      label: 'Fim do mês com os recorrentes',
      cents: totals.projectedTotalCents,
      share: share?.projectedTotalCents,
      total: true,
    },
  ];
  return (
    <div className="flex flex-col gap-2">
      <table className="w-full border-collapse text-body tabular-nums">
        <caption className="sr-only">A conta do mês</caption>
        {two ? (
          <thead>
            <tr className="text-overline text-text-subtle uppercase">
              <td />
              <th scope="col" className="pb-1 pl-4 text-right font-semibold">
                Casal
              </th>
              <th scope="col" className="pb-1 pl-4 text-right font-semibold whitespace-nowrap">
                Sua metade
              </th>
            </tr>
          </thead>
        ) : null}
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.label}
              className={cn(r.total ? 'rule-t font-semibold' : 'hairline-b', 'align-middle')}
            >
              <th
                scope="row"
                className={cn('py-2 text-left font-normal', r.total && 'pt-2.5 font-semibold')}
              >
                <span className="flex flex-col">
                  <span>
                    {r.sign ? <span aria-hidden="true">{r.sign} </span> : null}
                    {r.label}
                  </span>
                  {r.count ? (
                    <span className="text-body-sm font-normal text-text-subtle">{r.count}</span>
                  ) : null}
                </span>
              </th>
              <td
                className={cn(
                  'py-2 pl-4 text-right whitespace-nowrap',
                  r.total ? 'pt-2.5 font-sans text-kpi-sm opsz-kpi' : 'font-medium',
                  r.total && two && 'max-tablet:text-section',
                )}
              >
                <MoneyText cents={r.cents} />
              </td>
              {two ? (
                <td
                  className={cn(
                    'py-2 pl-4 text-right whitespace-nowrap',
                    r.total ? 'pt-2.5 font-sans text-kpi-sm opsz-kpi' : 'font-medium',
                    r.total && 'max-tablet:text-section',
                  )}
                >
                  <MoneyText cents={r.share ?? 0} />
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      {note ? <p className="text-body-sm text-text-subtle">{note}</p> : null}
    </div>
  );
}

/** Uma parte da conta: sobretítulo (+ selo) · "N itens · R$ X", explicação e as linhas. */
function Section({
  title,
  tag,
  summary,
  hint,
  children,
}: {
  title: string;
  tag?: ReactNode;
  summary: ReactNode;
  hint?: string | undefined;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 hairline-b pb-1.5">
        <span className="flex items-center gap-2">
          <h3 id={id} className="text-overline font-semibold text-text-subtle uppercase">
            {title}
          </h3>
          {tag}
        </span>
        <span className="text-body-sm whitespace-nowrap text-text-subtle tabular-nums">
          {summary}
        </span>
      </div>
      {hint ? <p className="pt-0.5 text-body-sm text-text-subtle">{hint}</p> : null}
      {children}
    </section>
  );
}

/** "Ainda vai cair" com as duas origens: lançados com data e recorrentes, cada um com subtotal. */
function SubSection({
  title,
  tag,
  summary,
  hint,
  children,
}: {
  title: string;
  tag?: ReactNode;
  summary: ReactNode;
  hint?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
        <span className="flex items-center gap-2">
          <h4 id={id} className="text-body-sm font-semibold text-text">
            {title}
          </h4>
          {tag}
        </span>
        <span className="text-body-sm whitespace-nowrap text-text-subtle tabular-nums">
          {summary}
        </span>
      </div>
      {hint ? <p className="text-body-sm text-text-subtle">{hint}</p> : null}
      {children}
    </section>
  );
}

interface RowContext {
  mode: Mode;
  marks: Map<string, CategoryMark>;
  members: readonly MemberLike[];
  recurringById: ReadonlyMap<string, RecurringDto>;
  today: string;
}

const rowClass =
  'focus-ring transition-fast -mx-1.5 grid min-h-13 w-[calc(100%+var(--spacing)*3)] cursor-pointer grid-cols-[3rem_minmax(0,1fr)_auto_1rem] items-center gap-2.5 rounded-sm px-1.5 py-2 text-left press-row hover:bg-interaction-hover tablet:grid-cols-[3.5rem_minmax(0,1fr)_auto_1rem] tablet:gap-3';

/** Um pedaço da meta da linha; `wide` = só a partir do tablet (a categoria, como no desenho). */
interface MetaPart {
  key: string;
  node: ReactNode;
  wide?: boolean;
}

/**
 * "Casa · Nubank · Crédito": os pedaços com o mesmo "·" entre eles (decorativo — a linha inteira
 * é lida pelo `aria-label`). No celular os `wide` somem e o primeiro que sobra não leva "·".
 */
function MetaLine({ parts }: { parts: readonly MetaPart[] }) {
  const firstNarrow = parts.findIndex((p) => !p.wide);
  return (
    <span className="flex min-w-0 items-center gap-1.5 overflow-hidden text-body-sm whitespace-nowrap text-text-subtle">
      {parts.map((p, i) => (
        <span
          key={p.key}
          className={cn(
            'min-w-0 items-center gap-1.5',
            p.wide ? 'hidden tablet:inline-flex' : 'inline-flex',
            i === parts.length - 1 && 'truncate',
          )}
        >
          {i > 0 ? (
            <span aria-hidden="true" className={cn(i === firstNarrow && 'hidden tablet:inline')}>
              ·
            </span>
          ) : null}
          {p.node}
        </span>
      ))}
    </span>
  );
}

const categoryPart = (name: string, mark: CategoryMark): MetaPart => ({
  key: 'categoria',
  wide: true,
  node: (
    <>
      <CategoryDot color={mark} />
      <span className="truncate">{name}</span>
    </>
  ),
});
const textParts = (texts: readonly string[]): MetaPart[] =>
  texts.map((t) => ({ key: t, node: <span className="truncate">{t}</span> }));

function MemberPart({ text, member }: { text: string; member: MemberLike | undefined }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span
        aria-hidden="true"
        className={cn('size-2 shrink-0 rounded-full', memberDotClass[memberOrder(member)])}
      />
      <span className="truncate">{text}</span>
    </span>
  );
}

/** Valor da linha (na cor do texto, sem sinal: tudo aqui é gasto) e, no casal, a sua metade. */
function RowValue({ cents, share }: { cents: number; share: number | null }) {
  return (
    <span className="flex flex-col items-end">
      <MoneyText cents={cents} className="text-body font-medium text-text" />
      {share !== null ? (
        <span className="text-label whitespace-nowrap text-text-subtle tabular-nums">
          sua metade <MoneyText cents={share} />
        </span>
      ) : null}
    </span>
  );
}

function ExpenseRows({
  items,
  label,
  onOpen,
  mode,
  marks,
  members,
}: RowContext & {
  items: readonly ForecastTransactionItemDto[];
  label: string;
  onOpen: (id: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <ul aria-label={label} className="flex flex-col">
      {items.map((t) => {
        const hh = t.context === 'household';
        const ownShare = mode === 'consolidated' && hh;
        const cents = ownShare ? (t.yourShareCents ?? t.amountCents) : t.amountCents;
        const share = mode === 'couple' ? t.yourShareCents : null;
        const payer = mode === 'couple' ? findMember(members, t.paidByUserId) : undefined;
        const bankPay = [
          !hh && t.bank ? BANK_LABEL[t.bank] : null,
          t.paymentMethod ? PAYMENT_METHOD_LABEL[t.paymentMethod] : null,
        ].filter((p): p is string => p !== null);
        const spoken = [
          formatDayMonth(t.occurredOn),
          t.description,
          formatMoney(cents),
          ...(t.recurringId ? ['recorrente'] : []),
          t.category.name,
          ...(mode === 'couple' ? [paidByText(payer)] : []),
          ...(ownShare ? ['casal, sua parte'] : bankPay),
          ...(share !== null ? [`sua metade ${formatMoney(share)}`] : []),
        ].join(', ');
        const mark = markOf(marks, t.category.id);
        const parts: MetaPart[] =
          mode === 'couple'
            ? [
                {
                  key: 'quem',
                  node: <MemberPart text={paidByText(payer)} member={payer} />,
                },
                { key: 'categoria', wide: true, node: <span>{t.category.name}</span> },
              ]
            : [
                categoryPart(t.category.name, mark),
                ...textParts(ownShare ? ['Casal', 'Sua parte'] : bankPay),
              ];
        return (
          <li key={t.id} className="hairline-b">
            <button
              type="button"
              aria-label={spoken}
              className={rowClass}
              onClick={() => {
                onOpen(t.id);
              }}
            >
              <span className="text-body-sm text-text-subtle tabular-nums">
                {formatDateShort(t.occurredOn)}
              </span>
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="line-clamp-2 text-body wrap-anywhere text-text"
                    title={t.description}
                  >
                    {t.description}
                  </span>
                  {t.recurringId ? (
                    <Repeat aria-hidden="true" className="size-3.5 shrink-0 text-text-subtle" />
                  ) : null}
                </span>
                <MetaLine parts={parts} />
              </span>
              <RowValue cents={cents} share={share} />
              <ChevronRight aria-hidden="true" className="size-4 text-text-subtle" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function RecurringRows({
  items,
  label,
  onOpen,
  mode,
  marks,
  members,
  recurringById,
  today,
}: RowContext & {
  items: readonly RecurringForecastItemDto[];
  label: string;
  onOpen: (id: string) => void;
}) {
  return (
    <ul aria-label={label} className="flex flex-col">
      {items.map((i) => {
        const hh = i.context === 'household';
        const ownShare = mode === 'consolidated' && hh;
        const cents = ownShare ? (i.yourShareCents ?? i.amountCents) : i.amountCents;
        const share = mode === 'couple' ? i.yourShareCents : null;
        const r = recurringById.get(i.recurringId);
        const payer = mode === 'couple' && r ? findMember(members, r.paidByUserId) : undefined;
        const isToday = i.chargeOn === today;
        const bankPay = [
          !hh && i.bank ? BANK_LABEL[i.bank] : null,
          r?.paymentMethod ? PAYMENT_METHOD_LABEL[r.paymentMethod] : null,
        ].filter((p): p is string => p !== null);
        const spoken = [
          isToday ? `hoje, ${formatDayMonth(i.chargeOn)}` : formatDayMonth(i.chargeOn),
          i.description,
          formatMoney(cents),
          'previsto',
          i.category.name,
          ...(mode === 'couple' && r ? [paysText(payer)] : []),
          ...(ownShare ? ['casal, sua parte'] : bankPay),
          ...(share !== null ? [`sua metade ${formatMoney(share)}`] : []),
        ].join(', ');
        const mark = markOf(marks, i.category.id);
        const parts: MetaPart[] =
          mode === 'couple'
            ? [
                ...(r
                  ? [{ key: 'quem', node: <MemberPart text={paysText(payer)} member={payer} /> }]
                  : []),
                { key: 'categoria', wide: true, node: <span>{i.category.name}</span> },
              ]
            : [
                categoryPart(i.category.name, mark),
                ...textParts(ownShare ? ['Casal', 'Sua parte'] : bankPay),
              ];
        return (
          <li key={`${i.recurringId}-${i.chargeOn}`} className="hairline-b">
            <button
              type="button"
              aria-label={spoken}
              className={rowClass}
              onClick={() => {
                onOpen(i.recurringId);
              }}
            >
              <span
                className={cn(
                  'text-body-sm tabular-nums',
                  isToday ? 'font-semibold text-text' : 'text-text-subtle',
                )}
              >
                {isToday ? 'hoje' : formatDateShort(i.chargeOn)}
              </span>
              <span className="flex min-w-0 flex-col leading-tight">
                <span
                  className="line-clamp-2 text-body wrap-anywhere text-text"
                  title={i.description}
                >
                  {i.description}
                </span>
                <MetaLine parts={parts} />
              </span>
              <RowValue cents={cents} share={share} />
              <ChevronRight aria-hidden="true" className="size-4 text-text-subtle" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
