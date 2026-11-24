import { CategoryDot, categoryBarClass, type CategoryColor } from '@/components/ui/data-table';
import { MoneyText } from '@/components/ui/money-text';
import { formatPercent, type Cents } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface CategoryBarItem {
  id: string;
  name: string;
  /** Marca da categoria: cor fixa (por id estável) ou vazada se repetiria cor (§16). */
  color: CategoryColor;
  cents: Cents;
  /** Participação no total, calculada pela API (0.32 = 32,0%). */
  share: number;
}

export interface CategoryBarsProps {
  items: readonly CategoryBarItem[];
  className?: string;
}

/**
 * Barras horizontais ordenadas ("Para onde foi o dinheiro"). HTML acessível: cada linha
 * traz nome, valor e % em texto; a barra é só reforço visual (largura relativa à maior).
 */
export function CategoryBars({ items, className }: CategoryBarsProps) {
  const max = Math.max(...items.map((i) => i.share), 0) || 1;
  return (
    <ul className={cn('flex flex-col', className)}>
      {items.map((item) => (
        <li
          key={item.id}
          data-mark={typeof item.color === 'number' ? `chart-${String(item.color)}` : item.color}
          className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 py-1.5 tablet:grid-cols-[8rem_minmax(0,1fr)_6rem_3.5rem] wide:grid-cols-[10rem_minmax(0,1fr)_6rem_3.5rem]"
        >
          <span className="inline-flex min-w-0 items-center gap-2 text-body text-text">
            <CategoryDot color={item.color} />
            {/* Até 2 linhas (nome completo no `title`), sem cortar "Restaurantes e delivery". */}
            <span className="line-clamp-2 leading-tight" title={item.name}>
              {item.name}
            </span>
          </span>
          <span
            aria-hidden="true"
            className="col-span-3 row-start-2 mt-1 h-2 rounded-sm bg-surface-sunken tablet:col-span-1 tablet:row-start-auto tablet:mt-0 dark:bg-surface-raised"
          >
            <span
              className={cn('block h-full rounded-sm', categoryBarClass(item.color))}
              style={{ width: `${String((item.share / max) * 100)}%` }}
            />
          </span>
          <MoneyText cents={item.cents} className="text-right text-body font-medium text-text" />
          <span className="text-right text-body-sm text-text-subtle tabular-nums">
            {formatPercent(item.share)}
          </span>
        </li>
      ))}
    </ul>
  );
}
