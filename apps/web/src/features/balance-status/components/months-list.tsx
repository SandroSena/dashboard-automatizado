import type { BalanceMonthDto } from '@repo/shared';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { MoneyText } from '@/components/ui/money-text';
import { SectionBlock } from '@/components/ui/section-header';
import { formatMonthAxis } from '@/lib/format';
import { cn } from '@/lib/utils';
import { BalanceText } from './balance-text';

const statusLabel = { past: 'Fechado', current: 'Em andamento' } as const;

/** Meses à vista sem abrir o histórico (um ano). */
const RECENT_MONTHS = 12;

/** "Fechado" / "Em andamento" e, sem receita lançada, o aviso (texto, nunca só cor). */
function MonthStatus({ m }: { m: BalanceMonthDto }) {
  return (
    <span className="text-body-sm text-text-subtle">
      {statusLabel[m.status]}
      {m.hasIncome ? null : ' · sem receita lançada'}
    </span>
  );
}

/**
 * "Veio do anterior" com a seta de transporte (↳); quando vem do ponto de partida, a origem
 * fica numa linha abaixo (não quebra no meio da coluna).
 */
function CarryIn({ m }: { m: BalanceMonthDto }) {
  return (
    <span className="inline-flex flex-col items-end">
      <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
        <span aria-hidden="true" className="text-text-subtle">
          ↳
        </span>
        <BalanceText cents={m.carryInCents} />
      </span>
      {m.carryInSource === 'starting_point' ? (
        <span className="text-body-sm whitespace-nowrap text-text-subtle"> (ponto de partida)</span>
      ) : null}
    </span>
  );
}

export interface MonthsListProps {
  months: readonly BalanceMonthDto[];
  className?: string;
}

/**
 * "Mês a mês" (do início até o mês corrente): o fim de um mês é o começo do seguinte. Tabela no
 * tablet/computador; cartões no celular ("fim" grande, "veio" pequeno). O mês corrente fica
 * destacado pela superfície **e** pelo texto "Em andamento".
 */
export function MonthsList({ months, className }: MonthsListProps) {
  // Ponto de partida de anos atrás = dezenas de meses: mostra os últimos 12 (o mês corrente, o
  // que importa, fica sempre à vista) e um botão para ver os anteriores.
  const [showAll, setShowAll] = useState(false);
  const hidden = showAll ? 0 : Math.max(0, months.length - RECENT_MONTHS);
  const shown = hidden > 0 ? months.slice(hidden) : months;
  const older = months.length - RECENT_MONTHS;
  return (
    <SectionBlock
      title="Mês a mês"
      subtitle="O fim de um mês é o começo do seguinte"
      className={className}
    >
      {older > 0 ? (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => {
            setShowAll((v) => !v);
          }}
          className="focus-ring transition-fast relative inline-flex min-h-6 items-center gap-1 self-start rounded-sm text-body-sm text-text-subtle select-none underline-offset-4 before:absolute before:-inset-x-1.5 before:-inset-y-2 before:content-[''] hover:text-text hover:underline active:text-text"
        >
          {showAll
            ? `Mostrar só os últimos ${String(RECENT_MONTHS)} meses`
            : `Mostrar ${older === 1 ? 'o mês anterior' : `os ${String(older)} meses anteriores`}`}
          <ChevronDown
            aria-hidden="true"
            className={cn('size-(--size-icon-sm) transition-fast', !showAll && 'rotate-180')}
          />
        </button>
      ) : null}
      <table className="hidden w-full border-collapse text-body tablet:table">
        <caption className="sr-only">Saldo mês a mês, do início até o mês atual</caption>
        <thead>
          <tr className="hairline-b">
            {['Mês', 'Veio do anterior', 'Receitas', 'Gastos', 'Fim do mês'].map((h, i) => (
              <th
                key={h}
                scope="col"
                className={cn(
                  'h-10 px-3 text-overline font-semibold text-text-subtle uppercase',
                  i === 0 ? 'text-left' : 'text-right',
                )}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((m) => (
            <tr
              key={m.month}
              aria-current={m.status === 'current' ? 'date' : undefined}
              className={cn(
                'hairline-b',
                m.status === 'current' && 'bg-surface-sunken dark:bg-surface-raised',
              )}
            >
              <th scope="row" className="px-3 py-3.5 text-left align-middle font-normal">
                <span className="mb-0.5 block font-semibold text-text">
                  {formatMonthAxis(m.month)}
                </span>
                <MonthStatus m={m} />
              </th>
              <td className="px-3 py-3.5 text-right align-middle tabular-nums">
                <CarryIn m={m} />
              </td>
              <td className="px-3 py-3.5 text-right align-middle tabular-nums">
                {m.incomeCents > 0 ? (
                  <MoneyText cents={m.incomeCents} sign="always" tone="semantic" />
                ) : (
                  <span className="text-text-subtle">—</span>
                )}
              </td>
              <td className="px-3 py-3.5 text-right align-middle tabular-nums">
                {m.expenseCents > 0 ? (
                  <MoneyText cents={-m.expenseCents} sign="always" tone="semantic" />
                ) : (
                  <span className="text-text-subtle">—</span>
                )}
              </td>
              <td className="px-3 py-3.5 text-right align-middle font-semibold tabular-nums">
                <BalanceText cents={m.closingCents} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul aria-label="Saldo mês a mês" className="tablet:hidden">
        {shown.map((m) => (
          <li
            key={m.month}
            aria-current={m.status === 'current' ? 'date' : undefined}
            className={cn(
              'flex items-start justify-between gap-4 px-3 py-3.5 hairline-b',
              m.status === 'current' && 'bg-surface-sunken dark:bg-surface-raised',
            )}
          >
            <div className="min-w-0">
              <p className="mb-0.5 font-semibold text-text">{formatMonthAxis(m.month)}</p>
              <MonthStatus m={m} />
            </div>
            {/* Valores nunca quebram; a origem "(ponto de partida)" desce para a sua linha (com
                valores de milhão a linha única passava por cima do "Fechado"). */}
            <div className="flex shrink-0 flex-col items-end text-right whitespace-nowrap tabular-nums">
              <span className="text-body font-semibold">
                <span className="sr-only">Fim do mês: </span>
                <BalanceText cents={m.closingCents} />
              </span>
              <span className="text-body-sm text-text-subtle">
                veio <BalanceText cents={m.carryInCents} />
              </span>
              {m.carryInSource === 'starting_point' ? (
                <span className="text-body-sm text-text-subtle"> (ponto de partida)</span>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </SectionBlock>
  );
}
