import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { TransactionLines } from '@/components/dashboard/transaction-lines';
import { useFreshIds } from '@/components/dashboard/use-fresh-ids';
import { EmptyState } from '@/components/ui/empty-state';
import { SectionBlock } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { blockActionClass } from '@/components/ui/text-link';
import { transactionsInfiniteOptions } from '@/lib/api/transactions';
import { formatMonthName, monthRange } from '@/lib/format';
import { BlockError, LaunchFirst } from './personal-blocks';

/** Quantos lançamentos o bloco mostra (contrato: `GET /transactions?limit=7`). */
export const RECENT_LIMIT = 7;

/**
 * Lançamentos recentes (Fase 7, opção A): os últimos do mês escolhido (no mês corrente, até
 * hoje — parcelas futuras não passam na frente), agrupados por dia, com + e − além da cor.
 * Só pessoais do dono (`context=personal`).
 */
export function RecentTransactionsBlock({ month, today }: { month: string; today: string }) {
  const range = monthRange(month);
  const future = range.from > today;
  const to = !future && range.to > today ? today : range.to;
  const q = useInfiniteQuery(
    transactionsInfiniteOptions({ context: 'personal', from: range.from, to }, RECENT_LIMIT),
  );
  const firstPage = q.data?.pages[0]?.items;
  const items = firstPage ?? [];
  const name = formatMonthName(month);
  // Lançamento novo (pelo formulário ou ao revalidar) abre espaço e acende (Fase 2 premium).
  const fresh = useFreshIds(firstPage, month);
  return (
    <SectionBlock
      title="Lançamentos recentes"
      subtitle={future ? `Já lançados em ${name}` : `Os últimos de ${name}`}
      actions={
        items.length > 0 ? (
          <Link to="/lancamentos" search={{ mes: month }} className={blockActionClass}>
            ver todos
          </Link>
        ) : null
      }
    >
      {q.isPending ? (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Carregando lançamentos recentes…</span>
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      ) : q.isError ? (
        <BlockError
          message="Não foi possível carregar os lançamentos recentes."
          onRetry={() => void q.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          title={future ? `Nada lançado em ${name} ainda` : `Nenhum lançamento em ${name}`}
          description={
            future
              ? 'Parcelas e lançamentos com data neste mês aparecem aqui.'
              : 'Os últimos lançamentos do mês aparecem aqui, do mais novo para o mais antigo.'
          }
          action={<LaunchFirst label="Lançar" />}
        />
      ) : (
        <TransactionLines
          items={items}
          groupByDay
          freshIds={fresh}
          label={`Lançamentos recentes de ${name}`}
        />
      )}
    </SectionBlock>
  );
}
