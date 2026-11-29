import type { HouseholdMemberDto, TransactionDto } from '@repo/shared';
import { ChevronRight, Repeat } from 'lucide-react';
import { useId } from 'react';
import { Badge } from '@/components/ui/badge';
import { CategoryTag } from '@/components/ui/data-table';
import { MoneyText } from '@/components/ui/money-text';
import { civilDateOf, formatDateShort, formatDayHeading, formatMoney } from '@/lib/format';
import { categoryMarks, markOf, type CategoryMark } from '@/lib/category-marks';
import {
  BANK_NONE_LABEL,
  bankLineLabel,
  baseDescription,
  PAYMENT_METHOD_LABEL,
  signedCents,
} from '@/lib/labels';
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
  /**
   * Há mais páginas: o último dia carregado pode estar incompleto, então ele não mostra a soma
   * (ela voltaria errada até "Carregar mais").
   */
  hasMore?: boolean;
  /** Filtro de tipo da lista ("Despesas"/"Receitas"): a soma do dia vira um valor só. */
  typeFilter?: 'expense' | 'income';
  /**
   * Filtro "Sem banco" ligado: os pessoais antigos dizem "Sem banco" (em itálico) para confirmar
   * o que se vê; sem o filtro, o pessoal sem banco não escreve nada (§22).
   */
  showNoBank?: boolean;
  /** "Próximos lançamentos" já aberto ao montar (`?proximos=aberto`); o toggle segue livre. */
  upcomingOpen?: boolean;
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

type RowProps = Omit<TransactionListProps, 'items' | 'today' | 'hasMore' | 'typeFilter'> & {
  marks: Map<string, CategoryMark>;
};

/**
 * Linha (protótipo `.tx-row`): descrição · categoria (bolinha) · forma de pagamento (e quem
 * pagou, no casal) · valor com sinal e cor · seta. No celular empilha: descrição e, embaixo,
 * categoria e pagamento; o valor fica à direita das duas linhas.
 */
function Row({
  t,
  members,
  showContext,
  showNoBank = false,
  onOpen,
  marks,
}: RowProps & { t: TransactionDto }) {
  const payer = t.context === 'household' ? findMember(members, t.paidByUserId) : undefined;
  const cents = signedCents(t);
  // Nome lido montado uma vez: a linha tem o pagamento duas vezes no DOM (celular e desktop) e
  // separadores visuais ("·") que não devem entrar no que o leitor de tela fala.
  const personal = t.context !== 'household';
  const spoken = [
    baseDescription(t),
    t.installment
      ? `parcela ${String(t.installment.number)} de ${String(t.installment.total)}`
      : null,
    t.recurringId ? 'recorrente' : null,
    showContext && !personal ? 'casal' : null,
    t.category.name,
    personal ? null : paidByText(payer),
    personal && t.bank ? `banco ${bankLineLabel(t.bank)}` : null,
    personal && !t.bank && showNoBank ? BANK_NONE_LABEL : null,
    t.paymentMethod ? PAYMENT_METHOD_LABEL[t.paymentMethod] : null,
    `${formatMoney(t.amountCents)}, ${t.type === 'income' ? 'receita' : 'despesa'} de ${formatDateShort(t.occurredOn)}`,
  ]
    .filter((p): p is string => p !== null)
    .join(', ');
  return (
    <li className="hairline-b">
      <button
        type="button"
        aria-label={spoken}
        onClick={() => {
          onOpen(t);
        }}
        className={cn(
          'focus-ring transition-fast grid w-full cursor-pointer items-center gap-x-3 gap-y-0.5 py-2.5 text-left press-row hover:bg-interaction-hover',
          'grid-cols-[minmax(0,1fr)_auto_1rem]',
          'desktop:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_8.5rem_1rem] desktop:gap-x-4 desktop:py-3',
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span
            className="line-clamp-2 text-body font-medium wrap-break-word text-text desktop:line-clamp-1"
            title={t.description}
          >
            {baseDescription(t)}
          </span>
          {t.installment ? (
            <Badge>
              <span className="sr-only">parcela </span>
              {t.installment.number}/{t.installment.total}
            </Badge>
          ) : null}
          {t.recurringId ? (
            <Badge className="gap-1">
              <Repeat aria-hidden="true" className="size-3" />
              Recorrente
            </Badge>
          ) : null}
          {showContext && t.context === 'household' ? <Badge tone="accent">Casal</Badge> : null}
        </span>
        <span className="col-start-1 row-start-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 desktop:col-start-2 desktop:row-start-1">
          <CategoryTag name={t.category.name} color={markOf(marks, t.category.id)} />
          {/* Celular: o pagamento (e quem pagou) segue a categoria na 2ª linha. */}
          <Extra
            t={t}
            payer={payer}
            showNoBank={showNoBank}
            className="inline-flex desktop:hidden"
          />
        </span>
        <Extra t={t} payer={payer} showNoBank={showNoBank} className="hidden desktop:flex" />
        <span className="col-start-2 row-span-2 row-start-1 text-right desktop:col-start-4 desktop:row-span-1">
          <MoneyText
            cents={cents}
            sign={cents > 0 ? 'always' : 'auto'}
            tone="semantic"
            className="text-body font-semibold"
          />
          <span className="sr-only">
            , {t.type === 'income' ? 'receita' : 'despesa'} de {formatDateShort(t.occurredOn)}
          </span>
        </span>
        <ChevronRight
          aria-hidden="true"
          className="col-start-3 row-span-2 row-start-1 size-4 text-text-subtle desktop:col-start-5 desktop:row-span-1"
        />
      </button>
    </li>
  );
}

/**
 * Banco e forma de pagamento ("Nubank · Crédito", só no pessoal — o banco é texto, nunca a cor
 * da marca) e, no casal, quem pagou (bolinha na cor fixa do membro + texto).
 */
function Extra({
  t,
  payer,
  showNoBank,
  className,
}: {
  t: TransactionDto;
  payer: HouseholdMemberDto | undefined;
  showNoBank: boolean;
  className?: string;
}) {
  const personal = t.context !== 'household';
  const bank = personal ? (
    t.bank ? (
      <span>
        <span className="sr-only">, banco </span>
        {bankLineLabel(t.bank)}
      </span>
    ) : showNoBank ? (
      <span className="italic">{BANK_NONE_LABEL}</span>
    ) : null
  ) : null;
  if (personal && !t.paymentMethod && !bank) return null;
  return (
    <span
      className={cn(
        'min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-body-sm text-text-subtle',
        className,
      )}
    >
      {t.context === 'household' ? (
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={cn('size-2 shrink-0 rounded-full', memberDotClass[memberOrder(payer)])}
          />
          {paidByText(payer)}
        </span>
      ) : null}
      {bank || t.paymentMethod ? (
        <span>
          {bank}
          {bank && t.paymentMethod ? (
            <>
              <span aria-hidden="true"> · </span>
              <span className="sr-only">, </span>
            </>
          ) : null}
          {t.paymentMethod ? PAYMENT_METHOD_LABEL[t.paymentMethod] : null}
        </span>
      ) : null}
    </span>
  );
}

/**
 * Soma do dia (decidida pelo usuário em 2026-11-26): soma as linhas exibidas — só formata o que
 * a API mandou, sem regra de domínio.
 * - "Todos": "saiu R$ X · entrou R$ Y" (ou só o tipo que houver); nunca um líquido sem nome.
 * - Filtro "Despesas"/"Receitas": um valor só, com sinal.
 * - "Pessoal e casal": a API não devolve a parte de quem vê em cada despesa do casal (e calcular
 *   a metade aqui seria regra de domínio — o centavo ímpar fica com quem pagou), então o casal
 *   entra **pelo total**: uma nota no alto da lista diz isso (e o leitor de tela ouve em cada dia).
 */
function DaySum({
  items,
  typeFilter,
  showContext,
}: {
  items: readonly TransactionDto[];
  typeFilter?: 'expense' | 'income';
  showContext: boolean;
}) {
  let out = 0;
  let inc = 0;
  for (const t of items) {
    if (t.type === 'income') inc += t.amountCents;
    else out += t.amountCents;
  }
  const coupleAtTotal =
    showContext && items.some((t) => t.context === 'household' && t.type === 'expense');
  // A nota visível fica uma vez só, no alto da lista ("Despesas do casal somadas pelo valor
  // total"); cada dia repete a informação só para o leitor de tela.
  const coupleNote = coupleAtTotal ? (
    <span className="sr-only">, com as despesas do casal pelo valor total</span>
  ) : null;
  if (typeFilter) {
    const cents = typeFilter === 'income' ? inc : -out;
    return (
      <>
        <MoneyText cents={cents} sign={cents > 0 ? 'always' : 'auto'} />
        {typeFilter === 'expense' ? coupleNote : null}
      </>
    );
  }
  return (
    <>
      {out > 0 ? (
        <span>
          saiu <MoneyText cents={out} />
          {coupleNote}
        </span>
      ) : null}
      {out > 0 && inc > 0 ? <span aria-hidden="true"> · </span> : null}
      {out > 0 && inc > 0 ? <span className="sr-only">, </span> : null}
      {inc > 0 ? (
        <span>
          entrou <MoneyText cents={inc} />
        </span>
      ) : null}
    </>
  );
}

/**
 * Dia: cabeçalho fixo ao rolar (abaixo do cabeçalho do app) com a data e a soma das linhas
 * daquele dia (`DaySum`); o dia incompleto (paginação) não mostra soma.
 */
function DayGroup({
  day,
  items,
  showTotal,
  typeFilter,
  ...rest
}: {
  day: string;
  items: TransactionDto[];
  showTotal: boolean;
  typeFilter?: 'expense' | 'income';
} & RowProps) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div
        data-day-header=""
        className="sticky top-(--layout-masthead-height) z-10 flex items-baseline justify-between gap-3 hairline-b bg-bg pt-4 pb-2"
      >
        <h2 id={id} className="text-overline font-semibold text-text-subtle uppercase">
          {formatDayHeading(day, Number(civilDateOf(new Date()).slice(0, 4)))}
        </h2>
        {showTotal ? (
          <span data-day-sum="" className="text-right text-label text-text-subtle tabular-nums">
            <span className="sr-only">Soma do dia: </span>
            <DaySum items={items} typeFilter={typeFilter} showContext={rest.showContext} />
          </span>
        ) : null}
      </div>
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
export function TransactionList({
  items,
  today,
  hasMore = false,
  typeFilter,
  upcomingOpen = false,
  ...rest
}: TransactionListProps) {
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
  const pastGroups = groupByDay(past);
  return (
    <div className="flex flex-col">
      {rest.showContext ? (
        <p data-couple-total-note="" className="hairline-b py-2.5 text-body-sm text-text-subtle">
          Somas de cada dia: despesas do casal pelo valor total.
        </p>
      ) : null}
      {future.length > 0 ? (
        // `open` só no primeiro render (atributo inicial): o React não volta a forçá-lo enquanto
        // a prop não muda, então fechar/abrir continua com quem vê.
        <details className="group hairline-b" open={upcomingOpen || undefined}>
          <summary className="focus-ring flex cursor-pointer list-none items-center justify-between gap-3 rounded-sm py-3">
            <span className="flex flex-col">
              <span className="text-overline font-semibold text-text-subtle uppercase">
                {allInstallments ? 'Próximas parcelas' : 'Próximos lançamentos'}
              </span>
              <span className="text-body text-text tabular-nums">
                {futureLabel} · <MoneyText cents={futureCents} />
              </span>
            </span>
            <ChevronRight
              aria-hidden="true"
              className="size-4 text-text-subtle transition-fast group-open:rotate-90"
            />
          </summary>
          {groupByDay([...future].reverse()).map((g) => (
            <DayGroup key={g.day} day={g.day} items={g.items} marks={marks} showTotal {...rest} />
          ))}
        </details>
      ) : null}
      {pastGroups.map((g, i) => (
        <DayGroup
          key={g.day}
          day={g.day}
          items={g.items}
          marks={marks}
          showTotal={!(hasMore && i === pastGroups.length - 1)}
          typeFilter={typeFilter}
          {...rest}
        />
      ))}
    </div>
  );
}
