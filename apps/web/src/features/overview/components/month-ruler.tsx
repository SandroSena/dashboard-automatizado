import type { MonthPaceDto, MonthStatus } from '@repo/shared';
import { CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { formatMonthName, formatPercent } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Largura (0–100%) de uma barra da régua; a fração vem da API, aqui só vira CSS. */
const width = (share: number) => `${String(Math.max(0, Math.min(1, share)) * 100)}%`;

function Bar({
  label,
  share,
  fillClass,
  marker,
  hatched = false,
  value,
}: {
  label: string;
  share: number;
  fillClass: string;
  /** Tracejado "onde estaria no ritmo do calendário" (fração do mês). */
  marker?: number;
  hatched?: boolean;
  value: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 tablet:grid-cols-[4.5rem_minmax(0,1fr)_11rem]">
      <span className="text-body-sm text-text-subtle">{label}</span>
      <span
        aria-hidden="true"
        className={cn(
          'relative block h-2.5 rounded-xs bg-surface-sunken dark:bg-surface-raised',
          hatched && 'hatch-subtle',
        )}
      >
        {hatched ? null : (
          <span
            className={cn('absolute inset-y-0 left-0 block rounded-xs', fillClass)}
            style={{ width: width(share) }}
          />
        )}
        {marker !== undefined ? (
          <span
            className="absolute -inset-y-1 block border-l-2 border-dashed border-text"
            style={{ left: width(marker) }}
          />
        ) : null}
      </span>
      <span className="col-start-2 text-body-sm text-text tablet:col-start-auto">{value}</span>
    </div>
  );
}

/**
 * Régua do mês (Fase 7, opção A — fica no cabeçalho, não é bloco): "já saiu X% do que entrou"
 * e "dia N de M", em duas barras na mesma escala. Os números e o estado (`ok` · `ahead` ·
 * `none`) vêm prontos da API (`summary.pace`). "Na frente do calendário" usa o ícone de atenção
 * em `--color-warning` com texto neutro — nada vermelho. Mês fechado: só "Saiu X% do que
 * entrou". Mês futuro (ou mês fechado sem receita): não aparece.
 *
 * Com a parte do casal ligada (P4), recebe o `consolidated.pace` (gasto = pessoais + parte do
 * casal; receita = pessoais) e diz isso no título ("com a sua parte do casal") — os textos e o
 * estado são os mesmos; nada é recalculado aqui.
 */
export interface MonthRulerProps {
  month: string;
  monthStatus: MonthStatus;
  pace: MonthPaceDto;
  /** O `pace` é o do consolidado (conta a sua parte do casal). */
  withHouseholdShare?: boolean;
}

export function MonthRuler({
  month,
  monthStatus,
  pace,
  withHouseholdShare = false,
}: MonthRulerProps) {
  const titleId = useId();
  const current = monthStatus === 'current';
  if (monthStatus === 'future') return null;
  if (!current && pace.spentShare === null) return null;
  const days = `dia ${String(pace.elapsedDays)} de ${String(pace.daysInMonth)}`;
  const spent = pace.spentShare === null ? null : formatPercent(pace.spentShare);
  const monthPct = formatPercent(pace.monthShare);

  let status: ReactNode = null;
  if (current && pace.spentShare === null) {
    status = (
      <>
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-text-subtle" />
        <span>Quando você lançar o que entrou no mês, esta régua mostra quanto disso já saiu.</span>
      </>
    );
  } else if (pace.status === 'ahead') {
    status = (
      <>
        <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
        <span>
          <strong className="font-semibold">O gasto está na frente do calendário.</strong> Já saiu{' '}
          {spent} do que entrou e o mês está em {monthPct}. Vale segurar um pouco até o dia{' '}
          {pace.daysInMonth}.
        </span>
      </>
    );
  } else if (pace.status === 'ok') {
    status = (
      <>
        <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-positive" />
        <span>
          <strong className="font-semibold">No ritmo.</strong> Já saiu {spent} do que entrou e o mês
          está em {monthPct}.
        </span>
      </>
    );
  }

  return (
    <section
      aria-labelledby={titleId}
      data-testid="month-ruler"
      data-basis={withHouseholdShare ? 'consolidated' : 'personal'}
      className="flex flex-col gap-2 rule-t pt-3 dark:bg-surface dark:px-6 dark:pb-4"
    >
      <h2 id={titleId} className="text-overline text-text-subtle uppercase">
        {current ? 'O mês até aqui' : `${formatMonthName(month)} inteiro`}
        {withHouseholdShare ? (
          // No celular vira uma 2ª linha inteira (sem "CASAL" sozinho); do `sm` em diante, "·".
          // O "·" segue no nome acessível (só fica visualmente oculto no celular).
          <>
            {' '}
            <span className="max-sm:sr-only">·</span>{' '}
            <span className="block sm:inline">com a sua parte do casal</span>
          </>
        ) : null}
      </h2>
      {current ? (
        <>
          {pace.spentShare === null ? (
            <Bar
              label="Dinheiro"
              share={0}
              fillClass=""
              hatched
              value={<span className="text-text-subtle">sem receita lançada</span>}
            />
          ) : (
            <Bar
              label="Já saiu"
              share={pace.spentShare}
              fillClass="bg-accent"
              marker={pace.monthShare}
              value={
                <>
                  <strong className="font-semibold tabular-nums">{spent}</strong> do que entrou
                </>
              }
            />
          )}
          <Bar
            label="Mês"
            share={pace.monthShare}
            fillClass="bg-text-subtle"
            value={
              <>
                <strong className="font-semibold tabular-nums">dia {pace.elapsedDays}</strong> de{' '}
                {pace.daysInMonth}
              </>
            }
          />
          <span className="sr-only">
            {spent
              ? `Já saiu ${spent} do que entrou${withHouseholdShare ? ', contando a sua parte do casal' : ''}. `
              : ''}
            Hoje é o {days} ({monthPct} do mês).
          </span>
        </>
      ) : (
        <Bar
          label="Saiu"
          share={pace.spentShare ?? 0}
          fillClass="bg-accent"
          value={
            <>
              <strong className="font-semibold tabular-nums">{spent}</strong> do que entrou
            </>
          }
        />
      )}
      {status ? (
        <p className="flex items-start gap-2 text-body-sm text-text" data-pace={pace.status}>
          {status}
        </p>
      ) : null}
    </section>
  );
}
