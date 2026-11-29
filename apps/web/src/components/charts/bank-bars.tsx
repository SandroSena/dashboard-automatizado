import type { Bank } from '@repo/shared';
import { Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { MoneyText } from '@/components/ui/money-text';
import { formatPercent, type Cents } from '@/lib/format';
import { BANK_LABEL, BANK_NONE_LABEL, bankUrlValue } from '@/lib/labels';
import { cn } from '@/lib/utils';

export interface BankBarItem {
  /** `null` = "Sem banco" (lançamentos pessoais de antes do campo). */
  bank: Bank | null;
  cents: Cents;
  /** Participação no total, calculada pela API (0.462 = 46,2%). */
  share: number;
}

/**
 * Cor de cada banco (§22): só na barra e no marcador quadrado — nunca em texto ou valor. "Outros"
 * é neutra (`bank-other`); "Sem banco" não tem cor (barra vazada e tracejada).
 */
export const bankFillClass: Readonly<Record<Bank, string>> = {
  bradesco: 'bg-bank-bradesco',
  itau: 'bg-bank-itau',
  nubank: 'bg-bank-nubank',
  other: 'bg-bank-other',
};

/** "Sem banco": vazado e tracejado (marcador e barra), sem cor de banco. */
const noBankOutlineClass =
  'border-[calc(var(--size-hairline-width)*1.5)] border-dashed border-text-subtle bg-transparent';

/** "< 0,1%" para fatias que existem mas arredondariam para "0,0%" (nunca "0,0%"). */
export function ShareText({ share }: { share: number }) {
  if (share > 0 && share < 0.001) {
    return (
      <>
        <span aria-hidden="true">&lt; 0,1%</span>
        <span className="sr-only">menos de 0,1%</span>
      </>
    );
  }
  return <>{formatPercent(share)}</>;
}

/** Ordem: valor desc; empate pela ordem fixa (Bradesco, Itaú, Nubank, Outros); "Sem banco" por último. */
const FIXED_ORDER: readonly (Bank | null)[] = ['bradesco', 'itau', 'nubank', 'other', null];

export function sortBankItems<T extends { bank: Bank | null; cents: Cents }>(
  items: readonly T[],
): T[] {
  return [...items].sort((a, b) => {
    if (a.bank === null || b.bank === null) return a.bank === null ? 1 : -1;
    const diff = Number(b.cents) - Number(a.cents);
    return diff !== 0 ? diff : FIXED_ORDER.indexOf(a.bank) - FIXED_ORDER.indexOf(b.bank);
  });
}

export interface BankBarsProps {
  /** Já na ordem de exibição (`sortBankItems`). */
  items: readonly BankBarItem[];
  /** Mês (`YYYY-MM`) dos links para Lançamentos filtrados por banco. */
  month: string;
}

/**
 * "Gastos por banco" (opção A, §22): uma linha por banco com marcador, nome, valor e %, e uma
 * barra de 8px proporcional à maior. Cada linha é um link para Lançamentos filtrados por banco e
 * mês (só a cor muda no hover, sem afundar — linha de lista, ADR 0026). As barras não se
 * desenham. "Sem banco" fica por último, separado por um fio, com barra vazada tracejada.
 */
export function BankBars({ items, month }: BankBarsProps) {
  const max = Math.max(...items.map((i) => i.share), 0) || 1;
  return (
    <ul className="flex flex-col">
      {items.map((item) => {
        const label = item.bank ? BANK_LABEL[item.bank] : BANK_NONE_LABEL;
        return (
          <li
            key={item.bank ?? 'sem-banco'}
            data-bank={item.bank ?? 'none'}
            className={cn('hairline-b last:border-b-0', item.bank === null && 'mt-1.5 hairline-t')}
          >
            <Link
              to="/lancamentos"
              search={{ mes: month, banco: bankUrlValue(item.bank) }}
              className={cn(
                'focus-ring transition-fast grid min-h-11 grid-cols-[minmax(0,1fr)_auto_3rem_1rem] items-center gap-x-2.5 gap-y-1.5 rounded-sm px-1 py-2',
                'press-row hover:bg-interaction-hover',
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                {/* "Sem banco" também tem marcador (vazado): o nome fica alinhado aos bancos. */}
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-2.5 shrink-0 rounded-xs',
                    item.bank ? bankFillClass[item.bank] : noBankOutlineClass,
                  )}
                />
                <span
                  className={cn(
                    'line-clamp-2 text-body leading-tight',
                    item.bank ? 'text-text' : 'text-text-subtle',
                  )}
                >
                  {label}
                </span>
              </span>
              <span className="sr-only">, </span>
              <MoneyText cents={item.cents} className="text-right text-body text-text" />
              <span className="sr-only">, </span>
              <span className="text-right text-body-sm whitespace-nowrap text-text-subtle tabular-nums">
                <ShareText share={item.share} />
              </span>
              <span className="sr-only">: ver os lançamentos</span>
              <ChevronRight aria-hidden="true" className="size-4 text-text-subtle" />
              <span
                aria-hidden="true"
                className={cn(
                  'col-span-3 h-2 rounded-sm',
                  item.bank ? 'bg-interaction-hover' : undefined,
                )}
              >
                <span
                  className={cn(
                    'block h-full min-w-0.5 rounded-sm',
                    item.bank ? bankFillClass[item.bank] : noBankOutlineClass,
                  )}
                  style={{ width: `${String((item.share / max) * 100)}%` }}
                />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
