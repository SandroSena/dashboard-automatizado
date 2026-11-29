import type { BalanceMonthDto } from '@repo/shared';
import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { MoneyText } from '@/components/ui/money-text';
import { SectionBlock } from '@/components/ui/section-header';
import { formatMonthAxis } from '@/lib/format';
import { cn } from '@/lib/utils';
import { BalanceText } from './balance-text';

/** Estado escrito de cada linha (o fio cheio × tracejado e o itálico são só reforço). */
const statusLabel = { past: 'Fechado', current: 'Em andamento', next: 'Próximo' } as const;

/**
 * Coluna "Mês" fixa à esquerda quando a tabela rola de lado (valores de milhão). A célula fixa
 * precisa do mesmo fundo da linha, senão os valores passam por baixo dela à vista.
 */
const stickyMonth = (bg: string) => cn('sticky left-0 z-10', bg);

/** Fundo da linha: o mês em andamento em superfície; os outros no fundo da página. */
const rowBg = (m: BalanceMonthDto) =>
  m.status === 'current' ? 'bg-surface-sunken dark:bg-surface-raised' : 'bg-bg';

/** Fio à esquerda da linha: cheio no que aconteceu/em andamento, tracejado no próximo. */
const railClass = (m: BalanceMonthDto) =>
  cn(
    'border-l-(length:--size-rule-width)',
    m.status === 'next' ? 'border-dashed border-text-subtle' : 'border-rule',
  );

/** Nome do mês: itálico no próximo (todo previsto). */
function MonthName({ m }: { m: BalanceMonthDto }) {
  return (
    <span className={cn('mb-0.5 block font-semibold text-text', m.status === 'next' && 'italic')}>
      {formatMonthAxis(m.month)}
    </span>
  );
}

/** Fluxo com sinal; zero vira "—". */
function FlowCell({ cents }: { cents: number }) {
  return cents !== 0 ? (
    <MoneyText cents={cents} sign="always" tone="semantic" />
  ) : (
    <span className="text-text-subtle">—</span>
  );
}

/** Meses à vista sem abrir o histórico (um ano). */
const RECENT_MONTHS = 12;

/** "Fechado" / "Em andamento" e, sem receita lançada, o aviso (texto, nunca só cor). */
function MonthStatus({ m }: { m: BalanceMonthDto }) {
  return (
    <span className="text-body-sm text-text-subtle">
      <span className="whitespace-nowrap">{statusLabel[m.status]}</span>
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
 * Se a caixa rola de lado (valores de milhão), ela fica focável pelo teclado; reavalia quando o
 * tamanho muda.
 */
function useKeyboardScroll(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const check = () => {
      const scrolls = el.scrollWidth > el.clientWidth + 1;
      // Só vira parada de Tab quando não cabe (rolar de lado pelo teclado — WCAG 2.1.1).
      if (scrolls) el.setAttribute('tabindex', '0');
      else el.removeAttribute('tabindex');
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [ref]);
}

/**
 * "Mês a mês" (do início até o próximo mês): o fim de um mês é o começo do seguinte. Tabela no
 * tablet/computador; cartões no celular ("fim" grande, "no mês" e "veio" pequenos). O mês
 * corrente fica destacado pela superfície **e** pelo texto "Em andamento"; o próximo, pelo texto
 * "Próximo", com o fio tracejado e o mês em itálico.
 */
export function MonthsList({ months, className }: MonthsListProps) {
  // Ponto de partida de anos atrás = dezenas de meses: mostra os últimos 12 (o mês corrente, o
  // que importa, fica sempre à vista) e um botão para ver os anteriores.
  const [showAll, setShowAll] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  useKeyboardScroll(scrollRef);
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
      {/* Valores de milhão em todas as colunas: a tabela rola de lado em vez de vazar. */}
      <div
        role="region"
        aria-label="Tabela mês a mês (rola de lado se não couber)"
        ref={scrollRef}
        className="focus-ring hidden overflow-x-auto tablet:block"
      >
        <table className="w-full border-collapse text-body">
          <caption className="sr-only">Saldo mês a mês, do início até o próximo mês</caption>
          <thead>
            <tr className="hairline-b">
              {[
                'Mês',
                'Veio do anterior',
                'Receitas',
                'Gastos',
                'Resultado do mês',
                'Fim do mês',
              ].map((h, i) => (
                <th
                  key={h}
                  scope="col"
                  className={cn(
                    'h-10 px-3 text-overline font-semibold text-text-subtle uppercase',
                    i === 0 ? stickyMonth('bg-bg text-left') : 'text-right',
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
                <th
                  scope="row"
                  className={cn(
                    'px-3 py-3.5 text-left align-middle font-normal',
                    railClass(m),
                    stickyMonth(rowBg(m)),
                  )}
                >
                  <MonthName m={m} />
                  <MonthStatus m={m} />
                </th>
                <td className="px-3 py-3.5 text-right align-middle tabular-nums">
                  <CarryIn m={m} />
                </td>
                <td className="px-3 py-3.5 text-right align-middle tabular-nums">
                  <FlowCell cents={m.incomeCents} />
                </td>
                <td className="px-3 py-3.5 text-right align-middle tabular-nums">
                  <FlowCell cents={-m.expenseCents} />
                </td>
                <td className="px-3 py-3.5 text-right align-middle tabular-nums">
                  <FlowCell cents={m.monthResultCents} />
                </td>
                <td className="px-3 py-3.5 text-right align-middle font-semibold tabular-nums">
                  <BalanceText cents={m.closingCents} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul aria-label="Saldo mês a mês" className="tablet:hidden">
        {shown.map((m) => (
          <li
            key={m.month}
            aria-current={m.status === 'current' ? 'date' : undefined}
            className={cn(
              'flex items-start justify-between gap-4 px-3 py-3.5 hairline-b',
              railClass(m),
              m.status === 'current' && 'bg-surface-sunken dark:bg-surface-raised',
            )}
          >
            <div className="min-w-0">
              <MonthName m={m} />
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
                no mês{' '}
                <MoneyText
                  cents={m.monthResultCents}
                  sign={m.monthResultCents === 0 ? 'auto' : 'always'}
                />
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
