import { useRef, useState, type KeyboardEvent } from 'react';
import {
  formatDayMonth,
  formatMoney,
  formatMoneyCompact,
  formatMonthName,
  monthRange,
  weekdayOf,
} from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * Faixas do calendário em reais (só apresentação — o gasto de cada dia vem da API). 0 = sem
 * gasto; 1–4 = `--color-seq-1..4` (escala derivada da cor de destaque).
 */
export const DAY_BANDS = [
  { band: 0, label: 'sem gasto', max: 0 },
  { band: 1, label: 'até R$ 100', max: 10_000 },
  { band: 2, label: 'até R$ 300', max: 30_000 },
  { band: 3, label: 'até R$ 1 mil', max: 100_000 },
  { band: 4, label: 'mais de R$ 1 mil', max: Number.POSITIVE_INFINITY },
] as const;

export type DayBand = (typeof DAY_BANDS)[number]['band'];

export function bandOf(cents: number): DayBand {
  return DAY_BANDS.find((b) => cents <= b.max)?.band ?? 4;
}

// Classes literais (o Tailwind só gera o que aparece no código). Número: `text` nas faixas
// claras e `accent-contrast` nas mais fortes — no escuro o nível médio (3) fica num azul fundo
// e usa texto normal (contraste ≥ 4,5:1 testado nos tokens, `sequentialMix`).
const BAND_CLASS: Readonly<Record<DayBand, string>> = {
  0: 'bg-surface-sunken text-text dark:bg-surface-raised',
  1: 'bg-seq-1 text-text',
  2: 'bg-seq-2 text-text',
  3: 'bg-seq-3 text-accent-contrast dark:text-text',
  4: 'bg-seq-4 text-accent-contrast',
};

export const BAND_SWATCH: Readonly<Record<DayBand, string>> = {
  0: 'bg-surface-sunken dark:bg-surface-raised',
  1: 'bg-seq-1',
  2: 'bg-seq-2',
  3: 'bg-seq-3',
  4: 'bg-seq-4',
};

const WEEKDAYS = [
  { short: 'D', long: 'Dom', name: 'domingo' },
  { short: 'S', long: 'Seg', name: 'segunda' },
  { short: 'T', long: 'Ter', name: 'terça' },
  { short: 'Q', long: 'Qua', name: 'quarta' },
  { short: 'Q', long: 'Qui', name: 'quinta' },
  { short: 'S', long: 'Sex', name: 'sexta' },
  { short: 'S', long: 'Sáb', name: 'sábado' },
] as const;

export interface CalendarDay {
  /** `YYYY-MM-DD`. */
  date: string;
  expenseCents: number;
  count: number;
}

export interface DaysCalendarProps {
  /** `YYYY-MM`. */
  month: string;
  /** Hoje (São Paulo, da API). */
  today: string;
  /** Dias contados pela API (no mês corrente, até hoje). */
  days: readonly CalendarDay[];
  /** Dia que mais pesou (da API), anunciado como "o maior do mês". */
  topDate?: string | null;
  /** Mês futuro: tudo "ainda não chegou", mas com o que já foi lançado. */
  future?: boolean;
  /** Abre a lista do dia (tocar/Enter). */
  onSelectDay: (date: string) => void;
}

interface DayCell {
  kind: 'day';
  key: string;
  date: string;
  day: number;
  /** `null` = dia ainda não contado (não chegou). */
  cents: number | null;
  count: number;
  isToday: boolean;
  isTop: boolean;
}

/**
 * Valor escrito na célula: "R$ 749" até R$ 999; de R$ 1 mil para cima só "2,4 mil" (o "R$"
 * não cabe na célula de ~44px; a legenda em reais e o nome acessível com o valor completo dão o
 * contexto). Parecer de design da Fase 7.
 */
function cellValue(cents: number): string {
  const compact = formatMoneyCompact(cents);
  return cents >= 100_000 ? compact.replace(/^R\$\s/u, '') : compact;
}

type Cell = { kind: 'blank'; key: string } | DayCell;

/**
 * Dias do mês (Fase 7): grade de domingo a sábado com o valor escrito em cada dia (não só cor),
 * dias que ainda não chegaram tracejados e hoje com contorno. É uma `grid` ARIA com setas do
 * teclado (←→ um dia, ↑↓ uma semana, Home/End); cada dia é anunciado com data e valor. Abaixo de
 * 21rem (336px) de largura do bloco o valor sai da célula (fica no nome acessível e na lista do dia).
 */
export function DaysCalendar({
  month,
  today,
  days,
  topDate = null,
  future = false,
  onSelectDay,
}: DaysCalendarProps) {
  const { from, to } = monthRange(month);
  const lastDay = Number(to.slice(8));
  const byDate = new Map(days.map((d) => [d.date, d]));
  const offset = weekdayOf(from);
  const dayCells: DayCell[] = Array.from({ length: lastDay }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`;
    const d = byDate.get(date);
    return {
      kind: 'day' as const,
      key: date,
      date,
      day: i + 1,
      cents: d ? d.expenseCents : null,
      count: d?.count ?? 0,
      isToday: date === today,
      isTop: date === topDate,
    };
  });
  const cells: Cell[] = [
    ...Array.from({ length: offset }, (_, i): Cell => ({ kind: 'blank', key: `b${String(i)}` })),
    ...dayCells,
  ];
  const rows: Cell[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));

  const initial = dayCells.find((c) => c.isToday) ?? dayCells[0];
  const [active, setActive] = useState(initial?.key ?? '');
  const refs = useRef(new Map<string, HTMLElement>());

  const move = (date: string, delta: number) => {
    const day = Number(date.slice(8)) + delta;
    const clamped = Math.min(lastDay, Math.max(1, day));
    const next = `${month}-${String(clamped).padStart(2, '0')}`;
    setActive(next);
    refs.current.get(next)?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLElement>, date: string) => {
    const deltas: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -(Number(date.slice(8)) - 1),
      End: lastDay - Number(date.slice(8)),
    };
    const delta = deltas[e.key];
    if (delta === undefined) return;
    e.preventDefault();
    move(date, delta);
  };

  return (
    <div className="@container">
      <div
        role="grid"
        aria-label={`Gasto por dia em ${formatMonthName(month)}`}
        className="flex w-full flex-col gap-1"
      >
        <div role="row" className="grid grid-cols-7 gap-1">
          {WEEKDAYS.map((w) => (
            <div
              key={w.long}
              role="columnheader"
              className="pb-1 text-center text-label text-text-subtle"
            >
              <span aria-hidden="true" className="@min-[21rem]:hidden">
                {w.short}
              </span>
              <span aria-hidden="true" className="hidden @min-[21rem]:inline">
                {w.long}
              </span>
              <span className="sr-only">{w.name}</span>
            </div>
          ))}
        </div>
        {rows.map((row, r) => (
          <div key={String(r)} role="row" className="grid grid-cols-7 gap-1">
            {row.map((cell) => {
              if (cell.kind === 'blank') return <div key={cell.key} role="gridcell" />;
              // Mês futuro: dia sem nada lançado não é "sem gasto" (ainda não aconteceu).
              const notYet = cell.cents === null || (future && cell.cents === 0);
              const band = bandOf(cell.cents ?? 0);
              const value = notYet
                ? future
                  ? 'nada lançado'
                  : 'ainda não chegou'
                : cell.cents === 0
                  ? 'sem gasto'
                  : formatMoney(cell.cents ?? 0);
              const label = [
                formatDayMonth(cell.date),
                cell.isToday ? 'hoje' : null,
                value,
                cell.count > 0
                  ? cell.count === 1
                    ? '1 lançamento'
                    : `${String(cell.count)} lançamentos`
                  : null,
                cell.isTop ? 'o maior do mês' : null,
              ]
                .filter(Boolean)
                .join(', ');
              return (
                <div key={cell.key} role="gridcell">
                  <button
                    type="button"
                    ref={(el) => {
                      if (el) refs.current.set(cell.date, el);
                      else refs.current.delete(cell.date);
                    }}
                    tabIndex={cell.key === active ? 0 : -1}
                    aria-label={label}
                    aria-current={cell.isToday ? 'date' : undefined}
                    onFocus={() => {
                      setActive(cell.key);
                    }}
                    onKeyDown={(e) => {
                      onKey(e, cell.date);
                    }}
                    onClick={() => {
                      onSelectDay(cell.date);
                    }}
                    data-band={notYet ? 'future' : band}
                    className={cn(
                      'focus-ring transition-fast press-strong flex min-h-10 w-full cursor-pointer flex-col items-center justify-center rounded-sm px-0.5 py-1 leading-tight tabular-nums @min-[21rem]:min-h-12',
                      notYet
                        ? 'border border-dashed border-border-input text-text-subtle hover:bg-interaction-hover'
                        : BAND_CLASS[band],
                      cell.isToday && 'outline-2 -outline-offset-2 outline-text',
                    )}
                  >
                    <span aria-hidden="true" className="text-body-sm font-semibold">
                      {cell.day}
                    </span>
                    {!notYet && cell.cents === 0 ? (
                      // No celular a célula só tem o número: o traço diz "sem gasto" sem depender da cor.
                      <span aria-hidden="true" className="text-label @min-[21rem]:hidden">
                        –
                      </span>
                    ) : null}
                    {cell.cents !== null && cell.cents > 0 ? (
                      <span
                        aria-hidden="true"
                        className="hidden text-label whitespace-nowrap @min-[21rem]:block"
                      >
                        {cellValue(cell.cents)}
                      </span>
                    ) : null}
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Escala do calendário (redesenho premium, Fase 2): "menos ▢▢▢▢▢ mais" — a cor nunca anda
 * sozinha (o valor está em cada dia e no nome acessível); o leitor de tela ouve as faixas em
 * reais. Quando há, a amostra tracejada dos dias que ainda não chegaram ("ainda não chegou" no
 * mês atual, "nada lançado" no futuro).
 */
export function DaysLegend({
  notYetLabel = null,
  showNoSpend = true,
  className,
}: {
  notYetLabel?: string | null;
  /** Mês futuro: nenhum dia usa a cor "sem gasto" — ela sai da escala. */
  showNoSpend?: boolean;
  className?: string;
}) {
  const bands = DAY_BANDS.filter((b) => showNoSpend || b.band !== 0);
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-1 text-label text-text-subtle',
        className,
      )}
    >
      <p className="sr-only">Legenda das cores: {bands.map((b) => b.label).join(', ')}.</p>
      <span aria-hidden="true" className="inline-flex items-center gap-1">
        menos
        {bands.map((b) => (
          <span
            key={b.band}
            data-band={b.band}
            title={b.label}
            className={cn(
              'inline-block h-2.5 w-3.5 rounded-xs',
              BAND_SWATCH[b.band],
              // No escuro a amostra "sem gasto" quase some no fundo (1,18:1): vira contorno.
              b.band === 0 && 'dark:border dark:border-border-input dark:bg-transparent',
            )}
          />
        ))}
        mais
      </span>
      {notYetLabel ? (
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block size-2.5 rounded-xs border border-dashed border-border-input"
          />
          {notYetLabel}
        </span>
      ) : null}
    </div>
  );
}
