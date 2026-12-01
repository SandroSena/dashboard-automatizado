import type { BalanceStatusDto } from '@repo/shared';
import { Link } from '@tanstack/react-router';
import { Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { inlineLinkClass } from '@/components/ui/text-link';
import { STARTING_POINT_ANCHOR } from '@/lib/api/balance-status';
import { formatDateNumeric, formatMoney } from '@/lib/format';

/** Link discreto "Ajustar ponto de partida" (Preferências, já na seção). */
export function AdjustStartingPointLink({
  children = 'Ajustar ponto de partida',
}: {
  children?: ReactNode;
}) {
  return (
    <Link to="/preferencias" hash={STARTING_POINT_ANCHOR} className={inlineLinkClass}>
      {children}
    </Link>
  );
}

/**
 * "Como a conta é feita": os limites em letra pequena (só o que está lançado; vai até o próximo
 * mês; compra no cartão conta na data da compra) e de onde o saldo parte, com o link para ajustar.
 */
export function HowItWorks({
  startingPoint,
  countedFrom,
}: Pick<BalanceStatusDto, 'startingPoint' | 'countedFrom'>) {
  const origin = startingPoint
    ? `você ${startingPoint.amountCents < 0 ? 'devia' : 'tinha'} ${formatMoney(Math.abs(startingPoint.amountCents))} no fim de ${formatDateNumeric(startingPoint.date, true)}`
    : countedFrom
      ? `seu primeiro lançamento, ${formatDateNumeric(countedFrom, true)}`
      : 'nenhum ainda';
  return (
    <aside
      aria-label="Como a conta é feita"
      className="flex max-w-prose gap-2.5 hairline-t pt-4 text-body-sm text-pretty text-text-subtle desktop:max-w-4xl"
    >
      <Info aria-hidden="true" className="mt-0.5 size-(--size-icon-sm) shrink-0" />
      <div className="flex flex-col gap-1.5">
        <p>
          <strong className="font-semibold text-text">Como a conta é feita.</strong> Soma só o que
          está lançado e é pessoal: receitas, gastos, recorrentes (de gasto e de receita) e parcelas
          (o casal não entra). O <strong className="font-semibold text-text">próximo mês</strong>{' '}
          soma o que já tem data nele — receitas, gastos com data marcada e parcelas — e os
          recorrentes do mês; meses depois dele não entram. Compra no cartão conta{' '}
          <strong className="font-semibold text-text">na data da compra</strong>, não quando a
          fatura é paga. Gastos do dia a dia que você ainda não lançou não aparecem.
        </p>
        <p>
          Ponto de partida: {origin} · <AdjustStartingPointLink />
        </p>
      </div>
    </aside>
  );
}
