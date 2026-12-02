import type { HouseholdMemberDto, RecurringDto } from '@repo/shared';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { CategoryTag } from '@/components/ui/data-table';
import { MoneyText } from '@/components/ui/money-text';
import { categoryMarks, markOf, type CategoryMark } from '@/lib/category-marks';
import { formatDateNumeric, formatDayMonth, formatMoney } from '@/lib/format';
import { BANK_LABEL, PAYMENT_METHOD_LABEL } from '@/lib/labels';
import { findMember, memberDotClass, memberOrder, paysText } from '@/lib/members';
import { everyDayText, generatedText, isSoon, nextDateText } from '@/lib/recurring-text';
import { cn } from '@/lib/utils';

/** Ainda não começou: "Começa em 05/01/2027" (fica fora do total até começar). */
export const notStarted = (r: RecurringDto, today: string) =>
  r.status === 'active' && r.startsOn > today;

/** Ordem da lista: próxima cobrança, desempate pela descrição. */
export function byNextOccurrence(a: RecurringDto, b: RecurringDto): number {
  const an = a.nextOccurrenceOn ?? '9999-12-31';
  const bn = b.nextOccurrenceOn ?? '9999-12-31';
  if (an !== bn) return an < bn ? -1 : 1;
  return a.description.localeCompare(b.description, 'pt-BR');
}

/** "Próximo: 12 dez" · "Próximo: amanhã, 30 nov" · "Começa em 05/01/2027" · "Cancelado em …". */
function whenNext(r: RecurringDto, today: string): { text: string; soon: boolean } {
  if (r.status === 'canceled') {
    return {
      text: r.canceledAt
        ? `Cancelado em ${formatDateNumeric(r.canceledAt.slice(0, 10), true)}`
        : 'Cancelado',
      soon: false,
    };
  }
  const next = r.nextOccurrenceOn;
  if (!next) return { text: 'Sem próximo lançamento', soon: false };
  if (notStarted(r, today)) {
    return { text: `Começa em ${formatDateNumeric(next, true)}`, soon: false };
  }
  return { text: `Próximo: ${nextDateText(next, today)}`, soon: isSoon(next, today) };
}

/** Nome completo da linha para o leitor de tela. */
function rowLabel(r: RecurringDto, today: string, payer: string | null): string {
  const parts = [
    r.description,
    `${r.type === 'income' ? 'receita de ' : ''}${formatMoney(r.amountCents)} por mês`,
    everyDayText(r.dayOfMonth, true),
  ];
  if (r.status === 'canceled') parts.push('cancelado');
  else if (r.nextOccurrenceOn) {
    parts.push(
      notStarted(r, today)
        ? `começa em ${formatDayMonth(r.nextOccurrenceOn)}`
        : `próximo ${r.nextOccurrenceOn === today ? 'hoje, ' : ''}${formatDayMonth(r.nextOccurrenceOn)}`,
    );
  }
  parts.push(r.category.name);
  if (payer) parts.push(payer);
  if (r.bank) parts.push(BANK_LABEL[r.bank]);
  if (r.paymentMethod) parts.push(PAYMENT_METHOD_LABEL[r.paymentMethod]);
  return parts.join(', ');
}

/** Banco · pagamento (pessoal) ou "● Laura paga · Boleto" (casal); cancelado: quantos já saíram. */
function extraParts(r: RecurringDto, members: readonly HouseholdMemberDto[]): ReactNode[] {
  const parts: ReactNode[] = [];
  if (r.context === 'household') {
    const payer = findMember(members, r.paidByUserId);
    parts.push(
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className={cn('size-2 shrink-0 rounded-full', memberDotClass[memberOrder(payer)])}
        />
        {paysText(payer)}
      </span>,
    );
  } else if (r.bank) {
    parts.push(BANK_LABEL[r.bank]);
  }
  if (r.status === 'canceled') parts.push(generatedText(r.generatedCount));
  else if (r.paymentMethod) parts.push(PAYMENT_METHOD_LABEL[r.paymentMethod]);
  return parts;
}

/**
 * Itens separados por "·" (decorativo). O "·" fica no fim do item anterior: quando a linha
 * quebra, ele encerra a linha de cima em vez de abrir a de baixo (§23).
 */
function Dotted({ parts, className }: { parts: readonly ReactNode[]; className?: string }) {
  if (parts.length === 0) return null;
  return (
    <span className={cn('min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5', className)}>
      {parts.map((p, i) => (
        <span key={i} className="inline-flex items-center gap-x-1.5">
          {p}
          {i < parts.length - 1 ? <span aria-hidden="true">·</span> : null}
        </span>
      ))}
    </span>
  );
}

function Row({
  r,
  today,
  members,
  marks,
  onOpen,
}: {
  r: RecurringDto;
  today: string;
  members: readonly HouseholdMemberDto[];
  marks: Map<string, CategoryMark>;
  onOpen: (r: RecurringDto) => void;
}) {
  const off = r.status === 'canceled';
  const income = r.type === 'income';
  const when = whenNext(r, today);
  const payer = r.context === 'household' ? paysText(findMember(members, r.paidByUserId)) : null;
  const extra = extraParts(r, members);
  const tag = <CategoryTag name={r.category.name} color={markOf(marks, r.category.id)} />;
  return (
    <li className="hairline-b">
      <button
        type="button"
        aria-label={rowLabel(r, today, payer)}
        onClick={() => {
          onOpen(r);
        }}
        className={cn(
          'focus-ring transition-fast grid w-full cursor-pointer items-center gap-x-3 gap-y-0.5 py-2.5 text-left press-row hover:bg-interaction-hover',
          'grid-cols-[minmax(0,1fr)_auto_1rem]',
          'desktop:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1.1fr)_8.5rem_1rem] desktop:gap-x-4 desktop:py-3',
        )}
      >
        {/* Descrição (quebra em até 2 linhas) e, no desktop, a categoria embaixo. */}
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex min-w-0 items-start gap-2">
            <span
              title={r.description}
              className={cn(
                'line-clamp-2 min-w-0 text-body font-medium break-words',
                off ? 'text-text-subtle' : 'text-text',
              )}
            >
              {r.description}
            </span>
            {off ? <Badge className="mt-0.5">Cancelado</Badge> : null}
          </span>
          <span className="hidden desktop:inline-flex">{tag}</span>
        </span>

        {/* Valor por mês: nunca quebra nem corta. Receita com "+" e a cor de receita. */}
        <span className="col-start-2 row-start-1 self-start text-right whitespace-nowrap desktop:col-start-4 desktop:self-center">
          <span className="flex items-baseline justify-end gap-1 desktop:flex-col desktop:items-end desktop:gap-0">
            <MoneyText
              cents={r.amountCents}
              sign={income ? 'always' : 'auto'}
              tone={income && !off ? 'semantic' : 'neutral'}
              className={cn(
                'text-body font-semibold',
                off ? 'text-text-subtle' : income ? undefined : 'text-text',
              )}
            />
            <span className="text-label text-text-subtle">por mês</span>
          </span>
        </span>

        {/* Quando: "Todo dia 12" · "Próximo: 12/12". */}
        <span className="col-span-2 col-start-1 row-start-2 flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-body-sm text-text-subtle desktop:col-span-1 desktop:col-start-2 desktop:row-start-1 desktop:flex-col desktop:gap-0.5 desktop:text-body">
          <span className={off ? undefined : 'desktop:text-text'}>
            {everyDayText(r.dayOfMonth)}
          </span>
          <span aria-hidden="true" className="desktop:hidden">
            ·
          </span>
          <span
            className={cn(
              'desktop:text-body-sm',
              when.soon ? 'font-semibold text-text' : 'text-text-subtle',
            )}
          >
            {when.text}
          </span>
        </span>

        {/* Celular: categoria · banco · pagamento na 3ª linha; desktop: só banco e pagamento. */}
        <Dotted
          parts={[tag, ...extra]}
          className="col-span-2 col-start-1 row-start-3 flex text-body-sm text-text-subtle desktop:hidden"
        />
        <Dotted
          parts={extra}
          className="hidden text-body-sm text-text-subtle desktop:col-start-3 desktop:row-start-1 desktop:flex"
        />

        <ChevronRight
          aria-hidden="true"
          className="col-start-3 row-span-3 row-start-1 size-4 text-text-subtle desktop:col-start-5 desktop:row-span-1"
        />
      </button>
    </li>
  );
}

export interface RecurringListProps {
  /** Ativos (já na ordem da lista). */
  active: readonly RecurringDto[];
  canceled: readonly RecurringDto[];
  today: string;
  /** Membros do casal (ativos e ex-membros) para "quem paga". */
  members: readonly HouseholdMemberDto[];
  onOpen: (r: RecurringDto) => void;
}

/**
 * Lista dos recorrentes (opção aprovada): cabeçalho de colunas no desktop, uma linha por
 * recorrente (a linha inteira abre o editar) e os cancelados recolhidos no fim — abertos quando
 * não há nenhum ativo. Sem animação nas linhas (só a cor no hover); o chevron dos cancelados gira.
 */
export function RecurringList({ active, canceled, today, members, onOpen }: RecurringListProps) {
  const marks = categoryMarks([...active, ...canceled].map((r) => r.category));
  const row = (r: RecurringDto) => (
    <Row key={r.id} r={r} today={today} members={members} marks={marks} onOpen={onOpen} />
  );
  return (
    <div className="flex flex-col">
      <div
        aria-hidden="true"
        className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1.1fr)_8.5rem_1rem] gap-x-4 rule-t hairline-b py-1.5 text-overline font-semibold text-text-subtle uppercase desktop:grid"
      >
        <span>Recorrente</span>
        <span>Quando</span>
        <span>{members.length > 0 ? 'Quem paga e pagamento' : 'Banco e pagamento'}</span>
        <span className="text-right">Valor</span>
        <span />
      </div>
      {active.length > 0 ? (
        <ul aria-label="Recorrentes ativos" className="rule-t desktop:border-t-0">
          {active.map(row)}
        </ul>
      ) : null}
      {canceled.length > 0 ? (
        <details open={active.length === 0} className="group">
          <summary className="focus-ring flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-2.5 gap-y-0.5 hairline-b py-3 [&::-webkit-details-marker]:hidden">
            <ChevronDown
              aria-hidden="true"
              className="size-4 shrink-0 text-text-subtle transition-[rotate] duration-(--motion-duration-popover) ease-out group-open:rotate-180 reduced-motion:transition-none"
            />
            <span className="text-body font-semibold text-text">
              Cancelados ({canceled.length})
            </span>
            <span className="text-body-sm text-text-subtle">não geram mais lançamentos</span>
          </summary>
          <ul aria-label="Recorrentes cancelados">{canceled.map(row)}</ul>
        </details>
      ) : null}
    </div>
  );
}
