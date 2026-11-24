import type { HouseholdMemberDto, TransactionDto } from '@repo/shared';
import { ChevronRight } from 'lucide-react';
import { useId } from 'react';
import { Badge } from '@/components/ui/badge';
import { CategoryTag } from '@/components/ui/data-table';
import { MoneyText } from '@/components/ui/money-text';
import { civilDateOf, formatDateShort, formatDayHeading } from '@/lib/format';
import { categoryMarks, markOf, type CategoryMark } from '@/lib/category-marks';
import { baseDescription, PAYMENT_METHOD_LABEL, signedCents } from '@/lib/labels';
import { findMember, memberDotClass, memberOrder, paidByText } from '@/lib/members';
import { cn } from '@/lib/utils';

export interface TransactionListProps {
  items: readonly TransactionDto[];
  /** Membros do casal (ativos e ex-membros) para "quem pagou". */
  members: readonly HouseholdMemberDto[];
  /** Mostrar a marca "Casal" nos itens do casal (lista com pessoal + casal). */
  showContext: boolean;
  onOpen: (t: TransactionDto) => void;
  /** Hoje (dia civil): o que vier depois vai para "Próximas parcelas". */
  today: string;
}

function groupByDay(items: readonly TransactionDto[]) {
  const groups: { day: string; items: TransactionDto[] }[] = [];
  for (const t of items) {
    const last = groups[groups.length - 1];
    if (last?.day === t.occurredOn) last.items.push(t);
    else groups.push({ day: t.occurredOn, items: [t] });
  }
  return groups;
}

type RowProps = Omit<TransactionListProps, 'items' | 'today'> & {
  marks: Map<string, CategoryMark>;
};

function Row({ t, members, showContext, onOpen, marks }: RowProps & { t: TransactionDto }) {
  const payer = t.context === 'household' ? findMember(members, t.paidByUserId) : undefined;
  const cents = signedCents(t);
  return (
    <li className="hairline-b">
      <button
        type="button"
        onClick={() => {
          onOpen(t);
        }}
        className="focus-ring transition-fast grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 py-2.5 text-left hover:bg-interaction-hover tablet:px-2"
      >
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-body text-text" title={t.description}>
              {baseDescription(t)}
            </span>
            {t.installment ? (
              <Badge>
                <span className="sr-only">parcela </span>
                {t.installment.number}/{t.installment.total}
              </Badge>
            ) : null}
            {showContext && t.context === 'household' ? <Badge tone="accent">Casal</Badge> : null}
          </span>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <CategoryTag name={t.category.name} color={markOf(marks, t.category.id)} />
            {t.context === 'household' ? (
              <span className="inline-flex items-center gap-1.5 text-body-sm text-text-subtle">
                <span
                  aria-hidden="true"
                  className={cn('size-2 shrink-0 rounded-full', memberDotClass[memberOrder(payer)])}
                />
                {paidByText(payer)}
              </span>
            ) : null}
            {t.paymentMethod ? (
              <span className="text-body-sm text-text-subtle">
                {PAYMENT_METHOD_LABEL[t.paymentMethod]}
              </span>
            ) : null}
          </span>
        </span>
        <span className="text-right">
          <MoneyText
            cents={cents}
            sign={cents > 0 ? 'always' : 'auto'}
            tone={t.type === 'income' ? 'semantic' : 'neutral'}
            className="text-body font-medium text-text"
          />
          <span className="sr-only">
            , {t.type === 'income' ? 'receita' : 'despesa'} de {formatDateShort(t.occurredOn)}
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-4 text-text-subtle" />
      </button>
    </li>
  );
}

function DayGroup({ day, items, ...rest }: { day: string; items: TransactionDto[] } & RowProps) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2
        id={id}
        className="hairline-b pt-4 pb-1.5 text-overline font-semibold text-text-subtle uppercase"
      >
        {formatDayHeading(day, Number(civilDateOf(new Date()).slice(0, 4)))}
      </h2>
      <ul>
        {items.map((t) => (
          <Row key={t.id} t={t} {...rest} />
        ))}
      </ul>
    </section>
  );
}

/**
 * Lançamentos agrupados por dia (data desc), cada linha abre a edição. Lançamentos depois de
 * hoje (parcelas futuras) ficam numa seção própria, recolhida, acima do histórico (§16).
 */
export function TransactionList({ items, today, ...rest }: TransactionListProps) {
  // Uma lista: a mesma cor não se repete entre categorias diferentes; receita em positive.
  const marks = categoryMarks(items.map((t) => t.category));
  const future = items.filter((t) => t.occurredOn > today);
  const past = items.filter((t) => t.occurredOn <= today);
  const futureCents = future.reduce((sum, t) => sum + signedCents(t), 0);
  const allInstallments = future.every((t) => t.installment !== null);
  const futureLabel = allInstallments
    ? future.length === 1
      ? '1 parcela'
      : `${String(future.length)} parcelas`
    : future.length === 1
      ? '1 lançamento'
      : `${String(future.length)} lançamentos`;
  return (
    <div className="flex flex-col">
      {future.length > 0 ? (
        <details className="group hairline-b">
          <summary className="focus-ring flex cursor-pointer list-none items-center justify-between gap-3 rounded-sm py-3">
            <span className="flex flex-col">
              <span className="text-overline font-semibold text-text-subtle uppercase">
                {allInstallments ? 'Próximas parcelas' : 'Próximos lançamentos'}
              </span>
              <span className="text-body text-text">
                {futureLabel} · <MoneyText cents={futureCents} />
              </span>
            </span>
            <ChevronRight
              aria-hidden="true"
              className="size-4 text-text-subtle transition-fast group-open:rotate-90"
            />
          </summary>
          {groupByDay([...future].reverse()).map((g) => (
            <DayGroup key={g.day} day={g.day} items={g.items} marks={marks} {...rest} />
          ))}
        </details>
      ) : null}
      {groupByDay(past).map((g) => (
        <DayGroup key={g.day} day={g.day} items={g.items} marks={marks} {...rest} />
      ))}
    </div>
  );
}
