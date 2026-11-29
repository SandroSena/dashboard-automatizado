import type { HouseholdMemberDto } from '@repo/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { CategoryTag } from '@/components/ui/data-table';
import { FormAlert } from '@/components/ui/form-alert';
import { MoneyText } from '@/components/ui/money-text';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { SkeletonLines } from '@/components/ui/skeleton';
import { transactionsInfiniteOptions } from '@/lib/api/transactions';
import { errorMessage } from '@/lib/api-client';
import { formatDateShort } from '@/lib/format';
import { categoryMarks, markOf } from '@/lib/category-marks';
import { memberName, type MemberLike } from '@/lib/members';

export interface PersonTransactionsProps {
  householdId: string;
  /** Pessoa escolhida (KPI "Você pagou" / "Laura pagou"); `undefined` = fechado. */
  person: MemberLike | undefined;
  onClose: () => void;
  period: { from: string; to: string; label: string };
  categoryId?: string;
  members: readonly HouseholdMemberDto[];
}

/**
 * Despesas do casal pagas por uma pessoa no período. A API ainda não filtra por quem pagou:
 * buscamos as despesas do casal no período e mostramos só as dessa pessoa (pendência no backend).
 */
export function PersonTransactions({
  householdId,
  person,
  onClose,
  period,
  categoryId,
}: PersonTransactionsProps) {
  const query = useInfiniteQuery({
    ...transactionsInfiniteOptions(
      {
        context: 'household',
        householdId,
        from: period.from,
        to: period.to,
        type: 'expense',
        ...(person ? { paidByUserId: person.userId } : {}),
        ...(categoryId ? { categoryId } : {}),
      },
      100,
    ),
    enabled: person !== undefined,
  });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const name = memberName(person);
  const marks = categoryMarks(items.map((t) => t.category));

  return (
    <ResponsiveDialog
      open={person !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={name === 'Você' ? 'O que você pagou' : `O que ${name} pagou`}
      description={`Despesas do casal · ${period.label}`}
    >
      {query.isPending ? (
        <SkeletonLines lines={5} label="Carregando despesas" />
      ) : query.isError ? (
        <div className="flex flex-col items-start gap-3">
          <FormAlert tone="error" title="Não foi possível carregar">
            {errorMessage(query.error)}
          </FormAlert>
          <Button variant="secondary" onClick={() => void query.refetch()}>
            Tentar de novo
          </Button>
        </div>
      ) : items.length === 0 && !query.hasNextPage ? (
        <p className="text-body text-text-subtle">Nenhuma despesa paga no período.</p>
      ) : (
        <>
          <ul aria-label={`Despesas pagas por ${name}`} className="flex flex-col">
            {items.map((t) => (
              <li
                key={t.id}
                className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3 py-2 hairline-b"
              >
                <span className="text-body-sm text-text-subtle tabular-nums">
                  {formatDateShort(t.occurredOn)}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span
                    className="line-clamp-2 text-body wrap-break-word text-text desktop:line-clamp-1"
                    title={t.description}
                  >
                    {t.description}
                  </span>
                  <CategoryTag name={t.category.name} color={markOf(marks, t.category.id)} />
                </span>
                <MoneyText cents={-t.amountCents} className="text-body text-text" />
              </li>
            ))}
          </ul>
          {query.hasNextPage ? (
            <Button
              variant="secondary"
              loading={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
              className="self-start"
            >
              Carregar mais
            </Button>
          ) : null}
        </>
      )}
    </ResponsiveDialog>
  );
}
