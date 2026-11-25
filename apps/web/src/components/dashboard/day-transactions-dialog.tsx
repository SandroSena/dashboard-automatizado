import type { TransactionDto } from '@repo/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { transactionsInfiniteOptions } from '@/lib/api/transactions';
import type { FinanceContext } from '@/lib/finance-context';
import { formatDayHeading } from '@/lib/format';
import { TransactionLines } from './transaction-lines';

export interface DayTransactionsDialogProps {
  /** Dia aberto (`YYYY-MM-DD`) ou `null` (fechado). */
  date: string | null;
  onClose: () => void;
  ctx: FinanceContext;
  payerText?: (t: TransactionDto) => string | undefined;
}

/**
 * Lista de um dia do calendário ("tocar no dia abre a lista daquele dia", Fase 7). Só os
 * lançamentos do contexto do painel (pessoal = só do dono; casal = só do casal), da mesma API
 * da lista de Lançamentos.
 */
export function DayTransactionsDialog({
  date,
  onClose,
  ctx,
  payerText,
}: DayTransactionsDialogProps) {
  return (
    <ResponsiveDialog
      open={date !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={date ? capitalize(formatDayHeading(date)) : 'Lançamentos do dia'}
      description={
        ctx.kind === 'household' ? 'Despesas do casal neste dia.' : 'Seus lançamentos neste dia.'
      }
    >
      {date ? <DayList date={date} ctx={ctx} payerText={payerText} onOpen={onClose} /> : null}
    </ResponsiveDialog>
  );
}

const capitalize = (s: string) => s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1);

function DayList({
  date,
  ctx,
  payerText,
  onOpen,
}: {
  date: string;
  ctx: FinanceContext;
  payerText: DayTransactionsDialogProps['payerText'];
  onOpen: () => void;
}) {
  const q = useInfiniteQuery(
    transactionsInfiniteOptions(
      ctx.kind === 'household'
        ? { context: 'household', householdId: ctx.householdId, from: date, to: date }
        : { context: 'personal', from: date, to: date },
      50,
    ),
  );
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  if (q.isPending) {
    return (
      <div role="status" className="flex flex-col gap-3">
        <span className="sr-only">Carregando os lançamentos do dia…</span>
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </div>
    );
  }
  if (q.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="text-body text-text">Não foi possível carregar os lançamentos do dia.</p>
        <Button
          variant="secondary"
          size="sm"
          icon={<RotateCw aria-hidden="true" />}
          onClick={() => void q.refetch()}
        >
          Tentar de novo
        </Button>
      </div>
    );
  }
  if (items.length === 0) {
    return <p className="text-body text-text-subtle">Nenhum lançamento neste dia.</p>;
  }
  return (
    <TransactionLines
      items={items}
      payerText={payerText}
      label="Lançamentos do dia"
      onOpen={onOpen}
    />
  );
}
