import type { MonthPaceDto, MonthStatus } from '@repo/shared';
import { CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { EditorialNote } from '@/components/layout/page-headline';
import { formatDayMonth, formatMonthName, formatPercent, monthRange } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Posição (0–100%) na barra; a fração vem da API, aqui só vira CSS. */
const pct = (share: number) => `${String(Math.max(0, Math.min(1, share)) * 100)}%`;

/** Dias marcados na escala abaixo da barra (o último é o fim do mês). */
const TICK_DAYS = [1, 5, 10, 15, 20, 25] as const;

export interface MonthGaugeProps {
  month: string;
  monthStatus: MonthStatus;
  pace: MonthPaceDto;
  /** O `pace` é o do consolidado (conta a sua parte do casal — P4). */
  withHouseholdShare?: boolean;
  /** "atualizado hoje, 17:55" (mês corrente); nos outros meses, "mês fechado em …". */
  updatedAt?: string | undefined;
}

/**
 * Medidor do mês (redesenho premium, Fase 2 — substitui a "régua do mês" da Fase 7, ADR 0025):
 * quanto do que entrou já saiu (%), numa barra com a marca "hoje · dia N" e a escala de dias
 * embaixo, a linha de status ("No ritmo"/aviso) e quando foi atualizado. Os números e o estado
 * (`ok` · `ahead` · `none`) vêm prontos da API (`summary.pace` ou `consolidated.pace`); nada é
 * recalculado aqui. Mês fechado: sem a marca de hoje, "Mês fechado. Saíram X%…". Mês futuro:
 * não aparece (o topo mostra o aviso de mês futuro no lugar).
 */
export function MonthGauge({
  month,
  monthStatus,
  pace,
  withHouseholdShare = false,
  updatedAt,
}: MonthGaugeProps) {
  const titleId = useId();
  if (monthStatus === 'future') return null;
  const current = monthStatus === 'current';
  const spent = pace.spentShare === null ? null : formatPercent(pace.spentShare);
  const monthPct = formatPercent(pace.monthShare);
  const name = formatMonthName(month);
  const n = pace.daysInMonth;
  const ticks = [...TICK_DAYS.filter((d) => d < n - 2), n];

  let status: ReactNode;
  let tone: 'ok' | 'ahead' | 'info' = 'info';
  if (pace.spentShare === null) {
    status = current
      ? 'Quando você lançar o que entrou no mês, este medidor mostra quanto disso já saiu.'
      : `Sem receita lançada em ${name}: não há o que comparar.`;
  } else if (!current) {
    tone = 'ok';
    status = (
      <>
        <strong className="font-semibold text-text">Mês fechado.</strong> Saíram {spent} do que
        entrou{withHouseholdShare ? ', contando a sua parte do casal' : ''}.
      </>
    );
  } else if (pace.status === 'ahead') {
    tone = 'ahead';
    status = (
      <>
        <strong className="font-semibold text-text">O gasto está na frente do calendário.</strong> O
        mês está em {monthPct} e o gasto, em {spent} do que entrou. Vale segurar um pouco até o dia{' '}
        {n}.
      </>
    );
  } else {
    tone = 'ok';
    status = (
      <>
        <strong className="font-semibold text-text">No ritmo.</strong> O mês está em {monthPct} e o
        gasto, em {spent} do que entrou.
      </>
    );
  }

  const StatusIcon = tone === 'ahead' ? TriangleAlert : tone === 'ok' ? CircleCheck : Info;
  const lastDay = monthRange(month).to;

  return (
    <section
      aria-labelledby={titleId}
      data-testid="month-ruler"
      data-basis={withHouseholdShare ? 'consolidated' : 'personal'}
      className="flex min-w-0 flex-col"
    >
      <div className="mb-8 flex flex-col gap-1.5 tablet:flex-row tablet:items-baseline tablet:justify-between tablet:gap-3">
        <h2 id={titleId} className="text-overline text-text-subtle uppercase">
          {current ? 'O mês até aqui' : `${name} inteiro`}
          {withHouseholdShare ? <> · com a sua parte do casal</> : null}
        </h2>
        {spent ? (
          <p className="text-kpi-sm text-text tabular-nums opsz-kpi">
            {spent}
            <span className="ml-1 font-sans text-body-sm font-medium tracking-normal text-text-subtle">
              {current ? 'do que entrou já saiu' : 'do que entrou saiu'}
            </span>
          </p>
        ) : (
          <p className="text-body-sm text-text-subtle">sem receita lançada</p>
        )}
      </div>

      <div aria-hidden="true" className="relative">
        <div
          className={cn(
            'relative h-2 rounded-xs bg-interaction-pressed',
            pace.spentShare === null && 'hatch-subtle bg-transparent',
          )}
        >
          {pace.spentShare !== null ? (
            <span
              data-enter="fill"
              className="absolute inset-y-0 left-0 block rounded-xs bg-text"
              style={{ width: pct(pace.spentShare) }}
            />
          ) : null}
          {current ? (
            <span
              data-testid="gauge-today"
              className="absolute -inset-y-1.5 w-0.5 -translate-x-1/2 bg-accent"
              style={{ left: pct(pace.monthShare) }}
            >
              <span
                className={cn(
                  'absolute bottom-full mb-1 text-label font-semibold whitespace-nowrap text-accent',
                  // Perto das bordas o rótulo encosta no lado de dentro (não sai do bloco).
                  pace.monthShare > 0.85
                    ? 'right-0'
                    : pace.monthShare < 0.15
                      ? 'left-0'
                      : 'left-1/2 -translate-x-1/2',
                )}
              >
                hoje · dia {pace.elapsedDays}
              </span>
            </span>
          ) : null}
        </div>
        <div className="relative mt-2 h-5 text-label text-text-subtle tabular-nums">
          {ticks.map((d) => (
            <span
              key={d}
              className={cn(
                'absolute pt-1.5 before:absolute before:top-0 before:h-1 before:w-px before:bg-border',
                // O último dia encosta na borda direita (não sai do bloco); o traço fica nela.
                d === n ? '-translate-x-full before:right-0' : '-translate-x-1/2 before:left-1/2',
              )}
              style={{ left: pct(d / n) }}
            >
              {d}
            </span>
          ))}
        </div>
      </div>

      <span className="sr-only">
        {spent
          ? `${current ? 'Já saiu' : 'Saiu'} ${spent} do que entrou${withHouseholdShare ? ', contando a sua parte do casal' : ''}. `
          : ''}
        {current
          ? `Hoje é o dia ${String(pace.elapsedDays)} de ${String(n)} (${monthPct} do mês).`
          : ''}
      </span>

      <p
        className="mt-1 flex items-start gap-2 text-body-sm text-text-subtle"
        data-pace={pace.status}
      >
        <StatusIcon
          aria-hidden="true"
          className={cn(
            'mt-0.5 size-4 shrink-0',
            tone === 'ok'
              ? 'text-positive'
              : tone === 'ahead'
                ? 'text-warning'
                : 'text-text-subtle',
          )}
        />
        <span>{status}</span>
      </p>
      <EditorialNote className="mt-3">
        {current ? updatedAt : `mês fechado em ${formatDayMonth(lastDay)}`}
      </EditorialNote>
    </section>
  );
}
