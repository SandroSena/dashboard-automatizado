import { RotateCcw } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SectionHeader } from '@/components/ui/section-header';
import {
  SkeletonBars,
  SkeletonCalendar,
  SkeletonHBars,
  SkeletonLineChart,
} from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export interface ChartLegendItem {
  label: string;
  /** `var(--color-*)` da série. */
  color: string;
  /**
   * `hatch`: quadrado hachurado (meses futuros, Fase 6); `dashed`: linha tracejada (estimativa);
   * `dotted`: linha pontilhada (mês anterior, para comparar — Fase 7).
   */
  shape?: 'line' | 'square' | 'dot' | 'hatch' | 'dashed' | 'dotted';
}

export type ChartFrameState = 'ready' | 'loading' | 'empty' | 'error';

export interface ChartFrameProps {
  title: string;
  subtitle?: ReactNode;
  as?: 'h2' | 'h3';
  /** Resumo textual do gráfico (vira `aria-describedby`). Obrigatório. */
  summary: string;
  legend?: readonly ChartLegendItem[];
  /** Tabela alternativa ("ver tabela"), normalmente um `<DataTable>`. */
  table?: ReactNode;
  state?: ChartFrameState;
  /** Forma do skeleton enquanto carrega. */
  skeleton?: 'line' | 'bars' | 'hbars' | 'calendar';
  empty?: { title: string; description?: ReactNode; action?: ReactNode };
  errorMessage?: string;
  onRetry?: () => void;
  /** Ações extras à direita do título (ex.: alça de arraste). */
  actions?: ReactNode;
  /** Onde a legenda aparece: no cabeçalho (padrão) ou abaixo do gráfico. */
  legendPlacement?: 'header' | 'bottom';
  defaultView?: 'chart' | 'table';
  children: ReactNode;
  className?: string;
}

function LegendSwatch({ color, shape = 'line' }: Pick<ChartLegendItem, 'color' | 'shape'>) {
  if (shape === 'hatch' || shape === 'dashed' || shape === 'dotted') {
    return (
      <span
        aria-hidden="true"
        className={cn(
          'inline-block shrink-0',
          shape === 'hatch' ? 'size-2.5 rounded-xs border' : 'h-0.5 w-4',
        )}
        style={
          shape === 'hatch'
            ? {
                borderColor: color,
                backgroundImage: `repeating-linear-gradient(135deg, ${color} 0 1px, transparent 1px 3px)`,
              }
            : {
                backgroundImage:
                  shape === 'dotted'
                    ? `repeating-linear-gradient(90deg, ${color} 0 2px, transparent 2px 4px)`
                    : `repeating-linear-gradient(90deg, ${color} 0 4px, transparent 4px 7px)`,
              }
        }
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block shrink-0',
        shape === 'line' && 'h-0.5 w-4 rounded-full',
        shape === 'square' && 'size-2.5 rounded-xs',
        shape === 'dot' && 'size-2 rounded-full',
      )}
      style={{ backgroundColor: color }}
    />
  );
}

export function ChartLegend({
  items,
  className,
}: {
  items: readonly ChartLegendItem[];
  className?: string;
}) {
  return (
    <ul
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-1 text-body-sm text-text-subtle',
        className,
      )}
    >
      {items.map((item) => (
        <li key={item.label} className="inline-flex items-center gap-1.5">
          <LegendSwatch color={item.color} shape={item.shape} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

const skeletons = {
  line: SkeletonLineChart,
  bars: SkeletonBars,
  hbars: SkeletonHBars,
  calendar: SkeletonCalendar,
} as const;

/**
 * Moldura de gráfico: título (SectionHeader), legenda, "ver tabela" e resumo acessível.
 * Estados: carregando (skeleton com a forma do gráfico), vazio (EmptyState), erro (retry).
 * No escuro o bloco vira painel `surface` (elevação por tom).
 */
export function ChartFrame({
  title,
  subtitle,
  as = 'h2',
  summary,
  legend,
  table,
  state = 'ready',
  skeleton = 'line',
  empty,
  errorMessage = 'Não foi possível carregar este gráfico.',
  onRetry,
  actions,
  legendPlacement = 'header',
  defaultView = 'chart',
  children,
  className,
}: ChartFrameProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const summaryId = `${id}-summary`;
  const [view, setView] = useState<'chart' | 'table'>(table ? defaultView : 'chart');
  const SkeletonShape = skeletons[skeleton];
  const showTable = view === 'table' && table !== undefined;

  const headerActions =
    state === 'ready' && (legend || table || actions) ? (
      <>
        {legend && legendPlacement === 'header' && !showTable ? (
          <ChartLegend items={legend} className="hidden tablet:flex" />
        ) : null}
        {table ? (
          <button
            type="button"
            aria-pressed={showTable}
            onClick={() => {
              setView((v) => (v === 'chart' ? 'table' : 'chart'));
            }}
            className="focus-ring rounded-sm text-body-sm text-text-subtle underline-offset-4 hover:text-text hover:underline"
          >
            {showTable ? 'ver gráfico' : 'ver tabela'}
          </button>
        ) : null}
        {actions}
      </>
    ) : (
      actions
    );

  let body: ReactNode;
  if (state === 'loading') {
    body = <SkeletonShape label={`Carregando ${title}`} />;
  } else if (state === 'error') {
    body = (
      <div role="alert" className="flex flex-col items-start gap-3 py-6">
        <p className="text-body text-text">{errorMessage}</p>
        {onRetry ? (
          <Button
            variant="secondary"
            size="sm"
            icon={<RotateCcw aria-hidden="true" />}
            onClick={onRetry}
          >
            Tentar de novo
          </Button>
        ) : null}
      </div>
    );
  } else if (state === 'empty') {
    body = (
      <EmptyState
        title={empty?.title ?? 'Nada por aqui ainda'}
        description={empty?.description}
        action={empty?.action}
        headingLevel={as === 'h2' ? 'h3' : 'h4'}
      />
    );
  } else if (showTable) {
    body = table;
  } else {
    body = (
      <>
        <div className="w-full">{children}</div>
        {legend ? (
          <ChartLegend
            items={legend}
            className={cn('mt-3', legendPlacement === 'header' && 'tablet:hidden')}
          />
        ) : null}
      </>
    );
  }

  return (
    <figure
      aria-labelledby={titleId}
      aria-describedby={summaryId}
      className={cn(
        'm-0 flex min-w-0 flex-col gap-4 rule-t dark:bg-surface dark:px-6 dark:pb-6',
        className,
      )}
    >
      <SectionHeader
        title={title}
        subtitle={subtitle}
        as={as}
        titleId={titleId}
        actions={headerActions}
        rule={false}
      />
      <p id={summaryId} className="sr-only">
        {summary}
      </p>
      {body}
    </figure>
  );
}
