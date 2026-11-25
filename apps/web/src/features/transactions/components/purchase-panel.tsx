import type { HouseholdMemberDto, InstallmentPurchaseDto } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarCheck, ChevronRight, CircleCheck, Clock, RotateCw } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CategoryDot } from '@/components/ui/data-table';
import { FormAlert } from '@/components/ui/form-alert';
import { MoneyText } from '@/components/ui/money-text';
import { SidePanel } from '@/components/ui/side-panel';
import { Skeleton, SkeletonLines } from '@/components/ui/skeleton';
import { installmentPurchaseQueryOptions } from '@/lib/api/installments';
import { errorMessage, isApiError } from '@/lib/api-client';
import { categoryMarks, markOf } from '@/lib/category-marks';
import { civilDateOf, formatDateShort, formatMoney, formatMonthAxis } from '@/lib/format';
import { PAYMENT_METHOD_LABEL } from '@/lib/labels';
import { findMember, memberDotClass, memberOrder, paidByText } from '@/lib/members';
import { cn } from '@/lib/utils';

type Item = InstallmentPurchaseDto['items'][number];

/** Estado exibido de uma parcela: o da API + "próxima" (a primeira que ainda vai vencer). */
type ShownStatus = 'past' | 'today' | 'next' | 'upcoming';

const STATUS: Record<ShownStatus, { label: string; icon: ReactNode; className: string }> = {
  past: {
    label: 'passou',
    icon: <CircleCheck aria-hidden="true" className="size-4" />,
    className: 'text-text-subtle',
  },
  today: {
    label: 'hoje',
    icon: <CalendarCheck aria-hidden="true" className="size-4" />,
    className: 'font-semibold text-text',
  },
  next: {
    label: 'próxima',
    icon: <Clock aria-hidden="true" className="size-4 text-accent" />,
    className: 'font-semibold text-text',
  },
  upcoming: {
    label: 'a vencer',
    icon: <Clock aria-hidden="true" className="size-4" />,
    className: 'text-text-subtle',
  },
};

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

/**
 * "10 parcelas de R$ 312,90" · "12 parcelas de R$ 289,91 (a 1ª, R$ 289,99)" (regra R3: o
 * centavo vai na 1ª) · "10 parcelas" quando há valores diferentes (parcela editada). Só
 * descreve os valores que vieram da API.
 */
export function installmentsText(p: InstallmentPurchaseDto): string {
  const n = p.installmentTotal;
  const amounts = p.items.map((i) => i.amountCents);
  const [first, ...rest] = p.items;
  const base = plural(n, 'parcela', 'parcelas');
  if (amounts.length > 0 && amounts.every((a) => a === amounts[0])) {
    return `${base} de ${formatMoney(amounts[0] ?? 0)}`;
  }
  const [second] = rest;
  if (first?.number === 1 && second && rest.every((i) => i.amountCents === second.amountCents)) {
    return `${base} de ${formatMoney(second.amountCents)} (a 1ª, ${formatMoney(first.amountCents)})`;
  }
  return base;
}

function shownStatuses(items: readonly Item[]): Map<string, ShownStatus> {
  const next = items.find((i) => i.status === 'upcoming');
  return new Map(
    items.map((i) => [i.id, i.id === next?.id ? 'next' : i.status] as [string, ShownStatus]),
  );
}

/** "08 set" no ano corrente; "08 jan 27" nos outros. */
function shortDate(iso: string, year: string): string {
  return iso.slice(0, 4) === year
    ? formatDateShort(iso)
    : `${formatDateShort(iso)} ${iso.slice(2, 4)}`;
}

export interface PurchasePanelProps {
  open: boolean;
  onClose: () => void;
  /** Grupo da compra (`installment.groupId`); `undefined` enquanto se descobre pela parcela. */
  groupId: string | undefined;
  /** Falha ao descobrir o grupo pela parcela (ex.: parcela excluída). */
  resolveError?: unknown;
  /** Parcela marcada ("aberta"). */
  markedId?: string | undefined;
  /** "← Parcela N": volta ao editor de onde se veio. */
  onBack?: (() => void) | undefined;
  /** Tocar numa parcela abre o editor só dela. */
  onOpenInstallment: (transactionId: string) => void;
  /** Membros do casal (ativos e ex-membros), para "quem pagou" por parcela. */
  members: readonly HouseholdMemberDto[];
  layout?: 'auto' | 'panel' | 'sheet';
}

/**
 * Compra parcelada inteira (Fase 6, opção B): total, falta pagar, barra de andamento e a lista
 * numerada com o estado em ícone + texto ("passou", "hoje", "próxima", "a vencer"). Números e
 * estados vêm prontos da API (`GET /api/transactions/installments/:groupId`); fora do escopo
 * de quem vê, a API responde 404 e nada da compra aparece.
 */
export function PurchasePanel({
  open,
  onClose,
  groupId,
  resolveError,
  markedId,
  onBack,
  onOpenInstallment,
  members,
  layout,
}: PurchasePanelProps) {
  const q = useQuery({
    ...installmentPurchaseQueryOptions(groupId ?? ''),
    enabled: open && Boolean(groupId),
  });
  const p = q.data;
  const marked = p?.items.find((i) => i.id === markedId);

  const back =
    onBack && marked ? (
      <Button
        variant="ghost"
        size="sm"
        icon={<ArrowLeft aria-hidden="true" />}
        onClick={onBack}
        aria-label={`Voltar para a parcela ${String(marked.number)}`}
      >
        Parcela {marked.number}
      </Button>
    ) : null;

  const notFound =
    (resolveError !== undefined && resolveError !== null) ||
    (q.isError && isApiError(q.error) && q.error.status === 404);

  let body: ReactNode;
  if (notFound) {
    body = (
      <FormAlert tone="info" title="Compra não encontrada">
        Ela pode ter sido excluída, ou não está mais visível para você.
      </FormAlert>
    );
  } else if (q.isError) {
    body = (
      <div className="flex flex-col items-start gap-3">
        <FormAlert tone="error" title="Não foi possível abrir a compra">
          {errorMessage(q.error)}
        </FormAlert>
        <Button
          variant="secondary"
          icon={<RotateCw aria-hidden="true" />}
          onClick={() => void q.refetch()}
        >
          Tentar de novo
        </Button>
      </div>
    );
  } else if (!p) {
    body = (
      <div role="status" className="flex flex-col gap-4">
        <span className="sr-only">Carregando a compra…</span>
        <Skeleton className="h-4 w-1/2" />
        <div className="grid grid-cols-2 gap-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
        <SkeletonLines lines={6} label="Carregando as parcelas" />
      </div>
    );
  } else {
    body = (
      <PurchaseDetails
        p={p}
        markedId={markedId}
        members={members}
        onOpenInstallment={onOpenInstallment}
      />
    );
  }

  return (
    <SidePanel
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      overline="Compra parcelada"
      title={p?.description ?? (notFound ? 'Compra parcelada' : 'Carregando…')}
      back={back}
      meta={p && !notFound ? <PurchaseMeta p={p} members={members} /> : undefined}
      layout={layout}
    >
      {body}
    </SidePanel>
  );
}

/** Categoria · forma de pagamento · Pessoal/Casal · (casal) quem pagou — abaixo do título. */
function PurchaseMeta({
  p,
  members,
}: {
  p: InstallmentPurchaseDto;
  members: readonly HouseholdMemberDto[];
}) {
  const couple = p.context === 'household';
  const mark = markOf(categoryMarks([p.category]), p.category.id);
  const payer = couple ? findMember(members, p.paidByUserId) : undefined;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-text-subtle">
      <span className="inline-flex items-center gap-1.5">
        <CategoryDot color={mark} />
        {p.category.name}
      </span>
      {p.paymentMethod ? <span>{PAYMENT_METHOD_LABEL[p.paymentMethod]}</span> : null}
      <Badge tone={couple ? 'accent' : 'neutral'}>{couple ? 'Casal' : 'Pessoal'}</Badge>
      {couple ? (
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={cn('size-2 shrink-0 rounded-full', memberDotClass[memberOrder(payer)])}
          />
          {paidByText(payer)}
        </span>
      ) : null}
    </p>
  );
}

function PurchaseDetails({
  p,
  markedId,
  members,
  onOpenInstallment,
}: {
  p: InstallmentPurchaseDto;
  markedId: string | undefined;
  members: readonly HouseholdMemberDto[];
  onOpenInstallment: (id: string) => void;
}) {
  const listId = useId();
  const year = civilDateOf(new Date()).slice(0, 4);
  const couple = p.context === 'household';
  const statuses = shownStatuses(p.items);
  const passed = p.items.filter((i) => i.status !== 'upcoming').length;
  const upcoming = p.items.length - passed;
  const last = p.items[p.items.length - 1];
  const ends = last ? formatMonthAxis(last.occurredOn) : '';
  const sign = p.type === 'expense' ? -1 : 1;
  // Linhas na ordem dos números, com as excluídas no lugar delas.
  const rows: ({ kind: 'item'; item: Item } | { kind: 'missing'; number: number })[] = [
    ...p.items.map((item) => ({ kind: 'item' as const, item })),
    ...p.missingNumbers.map((number) => ({ kind: 'missing' as const, number })),
  ].sort(
    (a, b) =>
      (a.kind === 'item' ? a.item.number : a.number) -
      (b.kind === 'item' ? b.item.number : b.number),
  );

  return (
    <>
      <div className="grid grid-cols-2 gap-4 rule-t pt-3">
        <dl className="flex min-w-0 flex-col gap-1">
          <dt className="text-overline text-text-subtle uppercase">Total da compra</dt>
          <dd className="font-sans text-kpi-sm text-text tabular-nums opsz-kpi">
            <MoneyText cents={p.totalCents} />
          </dd>
          <dd className="text-body-sm text-text-subtle">
            {installmentsText(p)}
            {couple ? ' · casal, metade de cada um' : ''}
          </dd>
        </dl>
        <dl className="flex min-w-0 flex-col items-end gap-1 text-right">
          <dt className="text-overline text-text-subtle uppercase">Falta pagar</dt>
          <dd className="font-sans text-kpi-sm text-text tabular-nums opsz-kpi">
            <MoneyText cents={p.remainingCents} />
          </dd>
          <dd className="text-body-sm text-text-subtle">
            {upcoming > 0 ? (
              <>
                {plural(upcoming, 'parcela', 'parcelas')} ·{' '}
                <span className="whitespace-nowrap">termina em {ends}</span>
              </>
            ) : (
              <>
                Nada a vencer · <span className="whitespace-nowrap">terminou em {ends}</span>
              </>
            )}
          </dd>
        </dl>
      </div>

      <div className="flex flex-col gap-1.5">
        <span
          aria-hidden="true"
          className="h-1.5 rounded-sm bg-surface-sunken dark:bg-surface-raised"
        >
          <span
            className="block h-full rounded-sm bg-text-subtle"
            style={{ width: `${String((passed / Math.max(p.items.length, 1)) * 100)}%` }}
          />
        </span>
        <p className="flex flex-wrap justify-between gap-x-3 text-body-sm text-text-subtle">
          <span>
            {passed} de {p.items.length} já {passed === 1 ? 'passou' : 'passaram'} ·{' '}
            <MoneyText cents={p.paidCents} />
          </span>
          <span>{upcoming} a vencer</span>
        </p>
        {p.missingNumbers.length > 0 ? (
          <p className="text-body-sm text-text-subtle">
            {p.missingNumbers.length === 1
              ? `1 parcela excluída (nº ${String(p.missingNumbers[0])}); o total soma só as que existem.`
              : `${String(p.missingNumbers.length)} parcelas excluídas (nº ${p.missingNumbers.join(', ')}); o total soma só as que existem.`}
          </p>
        ) : null}
      </div>

      <section aria-labelledby={listId} className="flex flex-col">
        <div className="flex items-baseline justify-between gap-3 hairline-b pb-1.5">
          <h3 id={listId} className="text-body font-semibold text-text">
            Parcelas
          </h3>
          <span className="text-body-sm text-text-subtle">
            toque numa parcela para editar só ela
          </span>
        </div>
        <ol className="flex flex-col">
          {rows.map((row) => {
            if (row.kind === 'missing') {
              return (
                <li
                  key={`excluida-${String(row.number)}`}
                  className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-3 py-2.5 hairline-b text-body-sm text-text-subtle tablet:px-2"
                >
                  <span className="tabular-nums">
                    {row.number}/{p.installmentTotal}
                  </span>
                  <span className="italic">parcela excluída</span>
                </li>
              );
            }
            const i = row.item;
            const status = STATUS[statuses.get(i.id) ?? i.status];
            const isMarked = i.id === markedId;
            const itemPayer = couple ? findMember(members, i.paidByUserId) : undefined;
            return (
              <li key={i.id} className="hairline-b">
                <button
                  type="button"
                  aria-current={isMarked ? 'true' : undefined}
                  aria-label={[
                    `Parcela ${String(i.number)}/${String(p.installmentTotal)}`,
                    shortDate(i.occurredOn, year),
                    status.label,
                    ...(couple ? [paidByText(itemPayer)] : []),
                    formatMoney(sign * i.amountCents),
                    ...(isMarked ? ['aberta'] : []),
                  ].join(', ')}
                  onClick={() => {
                    onOpenInstallment(i.id);
                  }}
                  className={cn(
                    'focus-ring transition-fast grid w-full cursor-pointer grid-cols-[3rem_minmax(0,1fr)_auto_auto] items-center gap-3 py-2.5 pr-2 text-left hover:bg-interaction-hover tablet:px-2',
                    isMarked &&
                      'relative bg-interaction-hover before:absolute before:inset-y-0 before:left-0 before:w-0.75 before:bg-accent',
                  )}
                >
                  <span className="pl-1 text-body-sm font-semibold text-text tabular-nums">
                    <span className="sr-only">Parcela </span>
                    {i.number}/{p.installmentTotal}
                  </span>
                  <span className="flex min-w-0 flex-col gap-0.5 tablet:flex-row tablet:flex-wrap tablet:items-center tablet:gap-x-3 tablet:gap-y-1">
                    <span className="text-body-sm text-text-subtle tabular-nums tablet:w-20">
                      {shortDate(i.occurredOn, year)}
                    </span>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 text-body-sm',
                        status.className,
                      )}
                    >
                      {status.icon}
                      {status.label}
                    </span>
                    {couple ? (
                      <span className="inline-flex items-center gap-1.5 text-body-sm whitespace-nowrap text-text-subtle">
                        <span
                          aria-hidden="true"
                          className={cn(
                            'size-2 shrink-0 rounded-full',
                            memberDotClass[memberOrder(itemPayer)],
                          )}
                        />
                        {paidByText(itemPayer)}
                      </span>
                    ) : null}
                    {/* "aberta" fica no meio (selo), não no lugar da seta: os valores seguem
                        alinhados na mesma coluna (parecer de design da Fase 6). */}
                    {isMarked ? (
                      <Badge
                        tone="accent"
                        aria-hidden="true"
                        className="self-start tablet:self-auto"
                      >
                        aberta
                      </Badge>
                    ) : null}
                  </span>
                  <MoneyText
                    cents={sign * i.amountCents}
                    tone="semantic"
                    className="text-body font-medium"
                  />
                  <ChevronRight aria-hidden="true" className="size-4 text-text-subtle" />
                </button>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
