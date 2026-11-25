import type { WidgetSize } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CategoryDot } from '@/components/ui/data-table';
import { MoneyText } from '@/components/ui/money-text';
import { SectionBlock } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { blockActionClass } from '@/components/ui/text-link';
import { categoriesQueryOptions } from '@/lib/api/categories';
import { categoryMarks, colorFields, markOf } from '@/lib/category-marks';
import { PERSONAL_CONTEXT } from '@/lib/finance-context';
import { baseDescription } from '@/lib/labels';
import { addMonths, formatDateShort, formatMoney, formatMonthAxis, monthOf } from '@/lib/format';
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
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Carregando próximas parcelas…</span>
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      ) : q.isError ? (
        <BlockError
          message="Não foi possível carregar as próximas parcelas."
          onRetry={() => void q.refetch()}
        />
      ) : (
        <>
          <ul className="flex flex-col" aria-label="Próximas parcelas">
            {items.map((i) => {
              const c = i.categoryId ? byId.get(i.categoryId) : undefined;
              const { number, total } = i.installment;
              const ends = formatMonthAxis(addMonths(monthOf(i.date), total - number));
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
                        search: (prev) => ({
                          ...prev,
                          compra: i.groupId,
                          parcela: i.transactionId,
                        }),
                      });
                    }}
                    className={cn(
                      'focus-ring transition-fast grid w-full cursor-pointer items-center gap-x-3 py-1.5 text-left hover:bg-interaction-hover',
                      // No celular (< 640 px) o bloco ocupa a tela toda mas mede ~330 px: a coluna
                      // da barra espremia o nome ("Seg…") e sobrepunha "parcela 4 de 10" a
                      // "termina em". Ali a barra sai; "parcela N de M" já diz quanto falta.
                      detailed
                        ? 'grid-cols-[3.5rem_minmax(0,1fr)_auto_auto] tablet:grid-cols-[3.5rem_minmax(0,1fr)_auto_auto_auto]'
                        : 'grid-cols-[3.5rem_minmax(0,1fr)_auto_auto]',
                    )}
                  >
                    <span className="text-body-sm text-text-subtle tabular-nums">
                      {formatDateShort(i.date)}
                    </span>
                    <span className="flex min-w-0 flex-col leading-tight">
                      <span className="truncate text-body text-text" title={i.description}>
                        {name}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-body-sm text-text-subtle">
                        {c ? <CategoryDot color={markOf(marks, c.id)} /> : null}
                        parcela {number} de {total}
                      </span>
                    </span>
                    {detailed ? (
                      <span className="hidden w-32 flex-col gap-1 tablet:flex">
                        <span
                          aria-hidden="true"
                          className="h-1.5 rounded-sm bg-surface-sunken dark:bg-surface-raised"
                        >
                          <span
                            className="block h-full rounded-sm bg-text-subtle"
                            style={{ width: `${String(Math.min(1, number / total) * 100)}%` }}
                          />
                        </span>
                        <span className="text-label text-text-subtle">termina em {ends}</span>
                      </span>
                    ) : null}
                    <MoneyText cents={-i.amountCents} tone="semantic" className="text-body" />
                    <ChevronRight aria-hidden="true" className="size-4 text-text-subtle" />
                  </button>
                </li>
              );
            })}
          </ul>
          {data && data.months.length > 1 ? (
            <p className="text-body-sm text-text-subtle">
              Ao todo, {formatMoney(data.totalCents)} ainda a pagar em parcelas.
            </p>
          ) : null}
        </>
      )}
    </SectionBlock>
  );
}
