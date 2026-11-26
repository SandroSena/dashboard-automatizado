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
  /** Coluna de % (padrão: sim). */
  showShare?: boolean;
  className?: string;
}

/**
 * "Para onde foi o dinheiro" (redesenho premium, Fase 2 — protótipo): uma barra empilhada com a
 * parte de cada categoria e, embaixo, a lista ordenada com bolinha, nome, valor, % e uma barra
 * fina (largura relativa à maior). HTML acessível: cada linha traz nome, valor e % em texto; as
 * barras são só reforço visual. As participações vêm da API.
 */
export function CategoryBars({ items, showShare = true, className }: CategoryBarsProps) {
  const max = Math.max(...items.map((i) => i.share), 0) || 1;
  return (
    <div className={cn('flex flex-col', className)}>
      <div aria-hidden="true" data-testid="category-stack" className="mb-4 flex h-2.5 gap-0.5">
        {items.map((item) => (
          <span
            key={item.id}
            title={item.name}
            className={cn('h-full min-w-0.5 rounded-xs', categoryBarClass(item.color))}
            style={{ ...categoryColorStyle(item.color), flexGrow: item.share, flexBasis: 0 }}
          />
        ))}
      </div>
      <ul className="flex flex-col">
        {items.map((item) => (
          <li
            key={item.id}
            data-mark={categoryMarkName(item.color)}
            className={cn(
              'grid items-center gap-x-2.5 gap-y-1 py-2 hairline-b last:border-b-0',
              showShare
                ? 'grid-cols-[0.625rem_minmax(0,1fr)_auto_2.875rem]'
                : 'grid-cols-[0.625rem_minmax(0,1fr)_auto]',
            )}
          >
            <CategoryDot color={item.color} />
            {/* Até 2 linhas (nome completo no `title`), sem cortar "Restaurantes e delivery". */}
            <span className="line-clamp-2 text-body leading-tight text-text" title={item.name}>
              {item.name}
            </span>
            <MoneyText cents={item.cents} className="text-right text-body text-text" />
            {showShare ? (
              <span className="text-right text-body-sm text-text-subtle tabular-nums">
                {formatPercent(item.share)}
              </span>
            ) : null}
            <span
              aria-hidden="true"
              className="col-start-2 col-end-[-1] h-0.75 bg-interaction-hover"
            >
              <span
                className={cn('block h-full', categoryBarClass(item.color))}
                style={{
                  ...categoryColorStyle(item.color),
                  width: `${String((item.share / max) * 100)}%`,
                }}
              />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
