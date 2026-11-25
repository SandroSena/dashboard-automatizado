import {
  CategoryDot,
  categoryBarClass,
  categoryColorStyle,
  categoryMarkName,
  type CategoryColor,
} from '@/components/ui/data-table';
import { MoneyText } from '@/components/ui/money-text';
import { formatPercent, type Cents } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface CategoryBarItem {
  id: string;
  name: string;
  /** Marca da categoria: cor fixa (por id estável) ou vazada se "Sem cor" ou repetiria cor (§16). */
  color: CategoryColor;
  cents: Cents;
  /** Participação no total, calculada pela API (0.32 = 32,0%). */
  share: number;
}

export interface CategoryBarsProps {
  items: readonly CategoryBarItem[];
  /** Coluna de % (o bloco Pequeno esconde; o % continua na tabela). */
  showShare?: boolean;
  className?: string;
}

/**
 * Barras horizontais ordenadas ("Para onde foi o dinheiro"). HTML acessível: cada linha
 * traz nome, valor e % em texto; a barra é só reforço visual (largura relativa à maior).
 */
export function CategoryBars({ items, showShare = true, className }: CategoryBarsProps) {
  const max = Math.max(...items.map((i) => i.share), 0) || 1;
  return (
    <ul className={cn('flex flex-col', className)}>
      {items.map((item) => (
        <li
          key={item.id}
          data-mark={categoryMarkName(item.color)}
          className={cn(
            'grid items-center gap-x-3 py-1.5',
            showShare
              ? 'grid-cols-[minmax(0,1fr)_auto_auto] tablet:grid-cols-[8rem_minmax(0,1fr)_6rem_3.5rem] wide:grid-cols-[10rem_minmax(0,1fr)_6rem_3.5rem]'
              : 'grid-cols-[minmax(0,1fr)_auto] tablet:grid-cols-[7rem_minmax(0,1fr)_6rem]',
          )}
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
            className={cn(
              'row-start-2 mt-1 h-2 rounded-sm bg-surface-sunken tablet:col-span-1 tablet:row-start-auto tablet:mt-0 dark:bg-surface-raised',
              showShare ? 'col-span-3' : 'col-span-2',
            )}
          >
            <span
              className={cn('block h-full rounded-sm', categoryBarClass(item.color))}
              style={{
                ...categoryColorStyle(item.color),
                width: `${String((item.share / max) * 100)}%`,
              }}
            />
          </span>
          <MoneyText cents={item.cents} className="text-right text-body font-medium text-text" />
          {showShare ? (
            <span className="text-right text-body-sm text-text-subtle tabular-nums">
              {formatPercent(item.share)}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
