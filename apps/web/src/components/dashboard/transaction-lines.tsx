import type { TransactionDto } from '@repo/shared';
import { useNavigate } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { useId } from 'react';
import { CategoryDot } from '@/components/ui/data-table';
import { MoneyText } from '@/components/ui/money-text';
import { categoryMarks, markOf } from '@/lib/category-marks';
import { formatDateShort, formatMoney } from '@/lib/format';
import { baseDescription } from '@/lib/labels';
import { cn } from '@/lib/utils';

export interface TransactionLinesProps {
  items: readonly TransactionDto[];
  /** Agrupa por dia com o sobretítulo "25 NOV" (Lançamentos recentes). */
  groupByDay?: boolean;
  /** No casal: "você pagou" / "Laura pagou" antes da categoria. */
  payerText?: (t: TransactionDto) => string | undefined;
  /** Nome da lista para o leitor de tela. */
  label: string;
  /** Antes de abrir o lançamento (ex.: fechar a lista do dia). */
  onOpen?: () => void;
  /**
   * Lançamentos que acabaram de aparecer (Fase 2 premium): a linha abre espaço e acende por um
   * instante (`data-fresh`, globals.css). No primeiro render, nenhum.
   */
  freshIds?: ReadonlySet<string>;
  className?: string;
}

const signed = (t: TransactionDto) => (t.type === 'income' ? t.amountCents : -t.amountCents);

/**
 * Linhas de lançamento dos blocos do painel (Recentes, lista do dia): descrição, categoria (com a
 * marca de cor) e valor com sinal + e − **além** da cor (verde/vermelho). Cada linha abre a
 * edição do lançamento (`?lancamento=`), como na lista de Lançamentos.
 */
export function TransactionLines({
  items,
  groupByDay = false,
  payerText,
  label,
  onOpen,
  freshIds,
  className,
}: TransactionLinesProps) {
  const navigate = useNavigate();
  const groupId = useId();
  const marks = categoryMarks(
    items.map((t) => ({
      id: t.category.id,
      colorIndex: t.category.colorIndex,
      customColor: t.category.customColor,
      systemKey: t.category.systemKey,
    })),
  );
  const groups: { day: string; items: TransactionDto[] }[] = [];
  for (const t of items) {
    const last = groups[groups.length - 1];
    if (last?.day === t.occurredOn) last.items.push(t);
    else groups.push({ day: t.occurredOn, items: [t] });
  }

  const line = (t: TransactionDto) => {
    const name = t.installment
      ? `${baseDescription(t)} (${String(t.installment.number)}/${String(t.installment.total)})`
      : t.description;
    const payer = payerText?.(t);
    return (
      <li key={t.id} className="hairline-b" data-fresh={freshIds?.has(t.id) ? '' : undefined}>
        <button
          type="button"
          aria-label={`${formatDateShort(t.occurredOn)}, ${name}, ${t.category.name}${payer ? `, ${payer}` : ''}, ${formatMoney(signed(t), { sign: 'always' })}. Abrir lançamento`}
          onClick={() => {
            onOpen?.();
            void navigate({
              to: '.',
              resetScroll: false,
              search: (prev) => ({ ...prev, lancamento: t.id }),
            });
          }}
          className="focus-ring transition-fast grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 py-1.5 text-left press-row hover:bg-interaction-hover"
        >
          <span className="flex min-w-0 flex-col leading-tight">
            <span
              className="line-clamp-2 text-body wrap-break-word text-text desktop:line-clamp-1"
              title={t.description}
            >
              {name}
            </span>
            <span className="inline-flex min-w-0 items-center gap-1.5 text-body-sm text-text-subtle">
              <CategoryDot color={markOf(marks, t.category.id)} />
              <span className="truncate">
                {payer ? `${payer} · ` : ''}
                {t.category.name}
              </span>
            </span>
          </span>
          <MoneyText cents={signed(t)} sign="always" tone="semantic" className="text-body" />
          <ChevronRight aria-hidden="true" className="size-4 text-text-subtle" />
        </button>
      </li>
    );
  };

  if (!groupByDay) {
    return (
      <ul aria-label={label} className={cn('flex flex-col', className)}>
        {items.map(line)}
      </ul>
    );
  }
  return (
    <div role="list" aria-label={label} className={cn('flex flex-col gap-3', className)}>
      {groups.map((g, i) => (
        <div key={g.day} role="listitem" aria-labelledby={`${groupId}-${String(i)}`}>
          <p
            id={`${groupId}-${String(i)}`}
            className="text-overline text-text-subtle uppercase tabular-nums"
          >
            {formatDateShort(g.day)}
          </p>
          <ul className="flex flex-col">{g.items.map(line)}</ul>
        </div>
      ))}
    </div>
  );
}
