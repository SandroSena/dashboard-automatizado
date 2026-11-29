import type { UpcomingInstallmentsDto, WidgetSize } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  CategoryDot,
  categoryBarClass,
  categoryColorStyle,
  type CategoryColor,
} from '@/components/ui/data-table';
import { MoneyText } from '@/components/ui/money-text';
import { BlockFooter, SectionBlock } from '@/components/ui/section-header';
import { Skeleton, LoadingStatus } from '@/components/ui/skeleton';
import { blockActionClass } from '@/components/ui/text-link';
import { categoriesQueryOptions } from '@/lib/api/categories';
import { categoryMarks, colorFields, markOf } from '@/lib/category-marks';
import { PERSONAL_CONTEXT } from '@/lib/finance-context';
import { baseDescription } from '@/lib/labels';
import {
  formatDateShort,
  formatMoney,
  formatMonthAxis,
  formatMonthTitle,
  monthOf,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import { openLaunch } from '@/stores/launch-store';
import { upcomingInstallmentsQueryOptions } from '../api/dashboard';
import { BlockError, capitalize, CompactEmpty } from './personal-blocks';

const ctx = PERSONAL_CONTEXT;

const monthName = (ym: string) =>
  capitalize(
    new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(
      new Date(`${ym}-15T12:00:00Z`),
    ),
  );

/**
 * Próximas parcelas (Fase 5): o que já está comprometido nos próximos meses. Somas e itens vêm
 * prontos da API; aqui só formata. Pequeno: data, nome, "parcela 4 de 10" e valor; Médio/Grande:
 * + barra de andamento e "termina em jun/27". Fase 6: cada linha abre a compra inteira (já
 * marcando a parcela) e "ver todas" abre Lançamentos com "Só parcelados".
 */
export function UpcomingInstallmentsBlock({ size }: { size: WidgetSize }) {
  const q = useQuery(upcomingInstallmentsQueryOptions(ctx));
  const navigate = useNavigate();
  const categories = useQuery(categoriesQueryOptions(ctx, true));
  const data = q.data;
  const items = data?.items ?? [];
  const first = data?.months[0];
  const firstCount = first ? items.filter((i) => monthOf(i.date) === first.month).length : 0;
  const byId = new Map((categories.data ?? []).map((c) => [c.id, c]));
  const marks = categoryMarks(
    items.flatMap((i) => {
      const c = i.categoryId ? byId.get(i.categoryId) : undefined;
      return c ? [{ id: c.id, ...colorFields(c), systemKey: c.systemKey }] : [];
    }),
  );
  const detailed = size !== 'sm';

  // Nenhuma parcela a vencer: uma linha com botão (Fase 7, opção A), sem ocupar bloco inteiro.
  if (q.isSuccess && items.length === 0) {
    return (
      <CompactEmpty
        title="Próximas parcelas"
        text="Nenhuma compra parcelada."
        action={
          <Button
            variant="secondary"
            size="sm"
            aria-label="Lançar uma compra parcelada"
            onClick={() => {
              openLaunch({ type: 'expense', scope: 'personal' });
            }}
          >
            Lançar
          </Button>
        }
      />
    );
  }

  return (
    <SectionBlock
      title="Próximas parcelas"
      subtitle={
        first
          ? `${monthName(first.month)}: ${formatMoney(first.totalCents)} em ${
              firstCount === 1 ? '1 parcela' : `${String(firstCount)} parcelas`
            }`
          : 'O que já está comprometido nos próximos meses'
      }
      actions={
        first ? (
          <Link to="/lancamentos" search={{ parcelados: true }} className={blockActionClass}>
            ver todas
          </Link>
        ) : null
      }
    >
      {q.isPending ? (
        <LoadingStatus label="Carregando próximas parcelas…" className="flex flex-col gap-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </LoadingStatus>
      ) : q.isError ? (
        <BlockError
          message="Não foi possível carregar as próximas parcelas."
          onRetry={() => void q.refetch()}
        />
      ) : detailed && data ? (
        <InstallmentsTimeline
          data={data}
          colorOf={(categoryId) => {
            const c = categoryId ? byId.get(categoryId) : undefined;
            return c ? markOf(marks, c.id) : undefined;
          }}
          onOpen={(groupId, transactionId) => {
            void navigate({
              to: '.',
              resetScroll: false,
              search: (prev) => ({ ...prev, compra: groupId, parcela: transactionId }),
            });
          }}
        />
      ) : (
        <>
          <ul className="flex flex-col" aria-label="Próximas parcelas">
            {items.map((i) => {
              const c = i.categoryId ? byId.get(i.categoryId) : undefined;
              const { number, total } = i.installment;
              // "Seguro do carro (4/10)" → "Seguro do carro": a parcela já aparece embaixo.
              const name = baseDescription(i);
              return (
                <li key={`${i.transactionId}-${String(number)}`} className="hairline-b">
                  <button
                    type="button"
                    aria-label={`${formatDateShort(i.date)}, ${name}, parcela ${String(number)} de ${String(total)}, ${formatMoney(-i.amountCents)}. Ver a compra inteira`}
                    onClick={() => {
                      void navigate({
                        to: '.',
                        resetScroll: false,
                        search: (prev) => ({
                          ...prev,
                          compra: i.groupId,
                          parcela: i.transactionId,
                        }),
                      });
                    }}
                    className={cn(
                      'focus-ring transition-fast grid w-full cursor-pointer items-center gap-x-3 py-1.5 text-left press-row hover:bg-interaction-hover',
                      'grid-cols-[3.5rem_minmax(0,1fr)_auto_auto]',
                    )}
                  >
                    <span className="text-body-sm text-text-subtle tabular-nums">
                      {formatDateShort(i.date)}
                    </span>
                    <span className="flex min-w-0 flex-col leading-tight">
                      <span
                        className="line-clamp-2 text-body wrap-break-word text-text desktop:line-clamp-1"
                        title={i.description}
                      >
                        {name}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-body-sm text-text-subtle">
                        {c ? <CategoryDot color={markOf(marks, c.id)} /> : null}
                        parcela {number} de {total}
                      </span>
                    </span>
                    <MoneyText cents={-i.amountCents} tone="semantic" className="text-body" />
                    <ChevronRight aria-hidden="true" className="size-4 text-text-subtle" />
                  </button>
                </li>
              );
            })}
          </ul>
          {data && data.months.length > 1 ? (
            <BlockFooter>
              Ao todo, {formatMoney(data.totalCents)} ainda a pagar em parcelas.
            </BlockFooter>
          ) : null}
        </>
      )}
    </SectionBlock>
  );
}

/** Quantos meses a linha do tempo mostra (celular: 3; tablet: 4; os outros ficam em "ver todas"). */
const TIMELINE_MONTHS = 7;

/**
 * Próximas parcelas como linha do tempo horizontal por mês (redesenho premium, Fase 2 —
 * protótipo): mês, total do mês e, quando o mês tem uma parcela só, "nome · N de M" com os
 * traços da compra (um por parcela, cheios até a atual). Somas por mês, itens e total vêm da API
 * (`months`, `items`, `totalCents`); o mês com uma parcela abre a compra inteira.
 */
function InstallmentsTimeline({
  data,
  colorOf,
  onOpen,
}: {
  data: UpcomingInstallmentsDto;
  colorOf: (categoryId: string | null) => CategoryColor | undefined;
  onOpen: (groupId: string, transactionId: string) => void;
}) {
  const months = data.months.slice(0, TIMELINE_MONTHS);
  const last = data.months[data.months.length - 1];
  return (
    <>
      <ol
        aria-label="Próximas parcelas por mês"
        className="grid grid-cols-3 hairline-b tablet:grid-cols-4 desktop:grid-cols-7"
      >
        {months.map((m, index) => {
          const inMonth = data.items.filter((i) => monthOf(i.date) === m.month);
          const [only] = inMonth;
          const single = inMonth.length === 1 ? only : undefined;
          const name = single ? baseDescription(single) : '';
          const color = single ? colorOf(single.categoryId) : undefined;
          const content = (
            <>
              <span className="text-overline text-text-subtle uppercase">
                {formatMonthAxis(m.month)}
              </span>
              <MoneyText
                cents={m.totalCents}
                className="mt-2 block text-lead font-semibold tracking-tight text-text"
              />
              <span className="line-clamp-2 text-body-sm wrap-break-word text-text-subtle desktop:line-clamp-1">
                {single
                  ? `${name} · ${String(single.installment.number)} de ${String(single.installment.total)}`
                  : inMonth.length > 1
                    ? `${String(inMonth.length)} parcelas`
                    : 'a vencer'}
              </span>
              {single ? (
                <span aria-hidden="true" className="mt-2.5 flex gap-0.5">
                  {Array.from({ length: single.installment.total }, (_, j) => {
                    const on = j < single.installment.number;
                    return (
                      <span
                        key={j}
                        data-on={on || undefined}
                        style={on && color ? categoryColorStyle(color) : undefined}
                        className={cn(
                          'h-0.75 flex-1',
                          on
                            ? color
                              ? categoryBarClass(color)
                              : 'bg-text-subtle'
                            : 'bg-interaction-pressed',
                        )}
                      />
                    );
                  })}
                </span>
              ) : null}
            </>
          );
          return (
            <li
              key={m.month}
              className={cn(
                'min-w-0 border-border pt-1 pb-3.5 pl-3 first:pl-0 [&:not(:first-child)]:border-l',
                // Celular: 3 meses; tablet: 4; computador: 7.
                index >= 3 && 'hidden tablet:block',
                index >= 4 && 'tablet:hidden desktop:block',
              )}
            >
              {single ? (
                <button
                  type="button"
                  aria-label={`${formatMonthTitle(m.month)}: ${formatMoney(m.totalCents)}, ${name}, parcela ${String(single.installment.number)} de ${String(single.installment.total)}. Ver a compra inteira`}
                  onClick={() => {
                    onOpen(single.groupId, single.transactionId);
                  }}
                  className="focus-ring transition-fast flex w-full cursor-pointer flex-col items-stretch rounded-sm pr-2 text-left tabular-nums press-row hover:bg-interaction-hover"
                >
                  {content}
                </button>
              ) : (
                <div className="flex flex-col pr-2 tabular-nums">{content}</div>
              )}
            </li>
          );
        })}
      </ol>
      <BlockFooter>
        Ao todo, <strong className="font-semibold text-text">{formatMoney(data.totalCents)}</strong>{' '}
        ainda a pagar em parcelas
        {last && data.months.length < 12 ? ` · termina em ${formatMonthAxis(last.month)}` : ''}.
      </BlockFooter>
    </>
  );
}
