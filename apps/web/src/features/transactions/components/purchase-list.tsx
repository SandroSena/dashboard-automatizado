import type { InstallmentPurchaseSummaryDto } from '@repo/shared';
import { ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { CategoryTag } from '@/components/ui/data-table';
import { MoneyText } from '@/components/ui/money-text';
import { Skeleton } from '@/components/ui/skeleton';
import { categoryMarks, markOf, type CategoryMark } from '@/lib/category-marks';
import { formatDateShort, formatMoney, formatMonthAxis, formatMonthTitle } from '@/lib/format';
import { BANK_LABEL } from '@/lib/labels';
import { BankAndPayment } from './bank-and-payment';

export interface PurchaseListProps {
  /** Compras (`GET /api/transactions/installment-purchases`), na ordem da API. */
  items: readonly InstallmentPurchaseSummaryDto[];
  /** Quantas compras batem com o filtro (todas as páginas) — da API. */
  purchaseCount: number | undefined;
  /** "Falta pagar, ao todo" (Σ das despesas, todas as páginas) — da API. */
  remainingCentsTotal: number | undefined;
  /** Mês do filtro (`YYYY-MM`) ou `undefined` em "Todo o período". */
  month: string | undefined;
  /** Mostrar a marca "Casal" (lista com pessoal + casal). */
  showContext: boolean;
  /** Abre o painel da compra, marcando a parcela do período (ou a próxima). */
  onOpen: (groupId: string, transactionId: string | undefined) => void;
}

const monthOnly = (ym: string) => formatMonthTitle(ym).replace(/ de \d{4}$/, '');

function PurchaseRow({
  p,
  month,
  showContext,
  marks,
  onOpen,
}: {
  p: InstallmentPurchaseSummaryDto;
  month: string | undefined;
  showContext: boolean;
  marks: Map<string, CategoryMark>;
  onOpen: PurchaseListProps['onOpen'];
}) {
  const sign = p.type === 'expense' ? -1 : 1;
  const total = p.installmentTotal;
  const inPeriod = p.periodItems[p.periodItems.length - 1];
  const shown = month ? inPeriod : p.next;
  const passed = p.paidCount;
  const ends = formatMonthAxis(p.lastDate);
  const passedText = `${String(passed)} de ${String(p.parcelCount)} já ${passed === 1 ? 'passou' : 'passaram'}`;

  // "em novembro: 3/10 · −R$ 312,90" (com mês) · "próxima: 08 dez · 4/10" (todo o período).
  const periodText =
    month && inPeriod
      ? `em ${monthOnly(month)}: ${String(inPeriod.number)}/${String(total)}`
      : !month && p.next
        ? `próxima: ${formatDateShort(p.next.occurredOn)} · ${String(p.next.number)}/${String(total)}`
        : 'nenhuma parcela a vencer';
  const periodCents = month ? inPeriod?.amountCents : p.next?.amountCents;

  // Nome acessível com pausas entre as partes (o conteúdo visual é em colunas).
  const label = [
    `${p.description}, ${String(total)}x`,
    p.category.name,
    ...(p.context === 'personal' && p.bank ? [`banco ${BANK_LABEL[p.bank]}`] : []),
    passedText,
    `total ${formatMoney(sign * p.totalCents)}`,
    periodCents !== undefined ? `${periodText}, ${formatMoney(sign * periodCents)}` : periodText,
    `falta ${formatMoney(p.remainingCents)}`,
  ].join(', ');

  return (
    <li className="hairline-b">
      <button
        type="button"
        aria-label={label}
        onClick={() => {
          onOpen(p.groupId, shown?.id);
        }}
        className="focus-ring transition-fast grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 text-left press-row hover:bg-interaction-hover tablet:grid-cols-[minmax(0,1fr)_auto_auto] tablet:px-2"
      >
        <span className="flex min-w-0 flex-col gap-1">
          <span className="flex min-w-0 items-center gap-2">
            <span
              className="line-clamp-2 text-body wrap-break-word text-text desktop:line-clamp-1"
              title={p.description}
            >
              {p.description}
            </span>
            <Badge>
              {total}x<span className="sr-only"> parcelas</span>
            </Badge>
            {showContext && p.context === 'household' ? <Badge tone="accent">Casal</Badge> : null}
          </span>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <CategoryTag name={p.category.name} color={markOf(marks, p.category.id)} />
            <BankAndPayment p={p} className="text-body-sm text-text-subtle" />
          </span>
          <span className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="h-1.5 w-24 shrink-0 rounded-sm bg-surface-sunken dark:bg-surface-raised"
            >
              <span
                className="block h-full rounded-sm bg-text-subtle"
                style={{ width: `${String((passed / Math.max(p.parcelCount, 1)) * 100)}%` }}
              />
            </span>
            <span className="text-body-sm text-text-subtle">
              {passedText} · <span className="whitespace-nowrap">termina em {ends}</span>
            </span>
          </span>
        </span>
        <span className="col-span-2 row-start-2 flex flex-col gap-0.5 text-body-sm text-text-subtle tablet:col-span-1 tablet:row-start-auto tablet:items-end tablet:text-right">
          <MoneyText
            cents={sign * p.totalCents}
            tone="semantic"
            className="text-body font-medium"
          />
          <span>
            {periodText}
            {periodCents !== undefined ? (
              <>
                {' · '}
                <MoneyText cents={sign * periodCents} tone="semantic" />
              </>
            ) : null}
          </span>
          <span>
            falta <MoneyText cents={p.remainingCents} />
          </span>
        </span>
        <ChevronRight
          aria-hidden="true"
          className="col-start-2 row-start-1 size-4 text-text-subtle tablet:col-start-auto tablet:row-start-auto"
        />
      </button>
    </li>
  );
}

/**
 * Lista "Por compra" do filtro "Só parcelados" (Fase 6, L2): uma linha por compra com total,
 * a parcela do período e quanto falta. Tudo vem pronto da API (`installment-purchases`),
 * inclusive o "Falta pagar, ao todo". Tocar abre o painel "Compra parcelada".
 */
export function PurchaseList({
  items,
  purchaseCount,
  remainingCentsTotal,
  month,
  showContext,
  onOpen,
}: PurchaseListProps) {
  const marks = categoryMarks(items.map((p) => p.category));
  const count = purchaseCount ?? items.length;
  return (
    <div className="flex flex-col">
      <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 hairline-b py-3 text-body-sm text-text-subtle">
        <span>
          <span className="font-semibold text-text">
            {count === 1 ? '1 compra parcelada' : `${String(count)} compras parceladas`}
          </span>
          {month ? ` com parcela em ${formatMonthTitle(month)}` : ''}
        </span>
        {remainingCentsTotal === undefined ? (
          <Skeleton className="h-4 w-40" />
        ) : remainingCentsTotal > 0 ? (
          <span>
            Falta pagar, ao todo:{' '}
            <MoneyText cents={remainingCentsTotal} className="font-semibold text-text" />
          </span>
        ) : null}
      </p>
      <ul aria-label="Compras parceladas" className="flex flex-col">
        {items.map((p) => (
          <PurchaseRow
            key={p.groupId}
            p={p}
            month={month}
            showContext={showContext}
            marks={marks}
            onOpen={onOpen}
          />
        ))}
      </ul>
    </div>
  );
}
