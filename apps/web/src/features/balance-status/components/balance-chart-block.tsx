import type { BalanceStatusDto } from '@repo/shared';
import { BalanceChart } from '@/components/charts/balance-chart';
import { ChartFrame, type ChartLegendItem } from '@/components/charts/chart-frame';
import { seriesColor } from '@/components/charts/chart-theme';
import { DataTable } from '@/components/ui/data-table';
import { formatDateNumeric, formatMoney, formatMonthName, formatMonthTitle } from '@/lib/format';
import { capitalize } from '../lib/text';
import { BalanceText } from './balance-text';

type Status = BalanceStatusDto;
type Current = NonNullable<Status['current']>;
type Point = Status['daily'][number];

/** Resumo em texto do gráfico (leitor de tela): começo, hoje, mais baixo, volta e fim. */
export function chartSummary(status: Status, current: Current): string {
  const last = status.daily[status.daily.length - 1];
  const parts: string[] = [];
  parts.push(`Começa o mês em ${formatMoney(current.carryInCents)}`);
  parts.push(
    `hoje (${formatDateNumeric(status.today)}) está em ${formatMoney(current.todayBalanceCents)}`,
  );
  parts.push(
    `o mais baixo do mês é ${formatMoney(current.lowest.balanceCents)} em ${formatDateNumeric(current.lowest.date)}`,
  );
  if (current.recoversOn)
    parts.push(`volta ao positivo em ${formatDateNumeric(current.recoversOn)}`);
  if (last) {
    parts.push(`termina em ${formatMoney(last.balanceCents)} em ${formatDateNumeric(last.date)}`);
  }
  return `${parts.join(', ')}. Linha cheia até hoje (já aconteceu); tracejada depois (ainda vai acontecer).`;
}

/** Frase do rodapé: os marcadores com valores (no celular o gráfico não tem rótulos internos). */
function ChartFooter({ current }: { current: Current }) {
  const month = formatMonthName(current.month);
  return (
    <p>
      Mais baixo de {month}:{' '}
      <BalanceText cents={current.lowest.balanceCents} className="font-semibold text-text" /> em{' '}
      {formatDateNumeric(current.lowest.date)}.
      {current.recoversOn ? ` Volta ao positivo em ${formatDateNumeric(current.recoversOn)}.` : ''}
    </p>
  );
}

/**
 * "Saldo dia a dia" **só do mês corrente** (G1), com tabela alternativa e resumo em texto. O
 * próximo mês não tem gráfico (só a conta).
 */
export function BalanceChartBlock({
  status,
  current,
  className,
}: {
  status: Status;
  current: Current;
  className?: string;
}) {
  // Legenda só com o que está desenhado: um mês que começa hoje não tem linha cheia, e o último
  // dia do mês não tem tracejado.
  const realDays = status.daily.filter((p) => p.kind === 'real').length;
  const projectedDays = status.daily.length - realDays;
  const legend: ChartLegendItem[] = [
    ...(realDays > 1
      ? [{ label: 'Aconteceu', color: seriesColor.balance, shape: 'line' as const }]
      : []),
    ...(projectedDays > 0
      ? [{ label: 'Ainda vai acontecer', color: seriesColor.balance, shape: 'dashed' as const }]
      : []),
    {
      label: 'Mais baixo do mês',
      color: current.lowest.balanceCents < 0 ? seriesColor.expense : seriesColor.balance,
      shape: 'dot',
    },
    ...(current.recoversOn
      ? [{ label: 'Volta ao positivo', color: seriesColor.income, shape: 'dot' as const }]
      : []),
    { label: 'Zero', color: 'var(--color-text-subtle)', shape: 'line' },
  ];

  const table = (
    <DataTable<Point>
      caption={`Saldo no fim de cada dia de ${formatMonthTitle(current.month)}`}
      captionHidden
      columns={[
        {
          id: 'date',
          header: 'Dia',
          cell: (p) => formatDateNumeric(p.date),
          mobile: 'primary',
        },
        {
          id: 'kind',
          header: 'Situação',
          cell: (p) => (p.kind === 'real' ? 'Aconteceu' : 'Ainda vai acontecer'),
          mobile: 'secondary',
        },
        {
          id: 'balance',
          header: 'Saldo no fim do dia',
          align: 'right',
          cell: (p) => <BalanceText cents={p.balanceCents} />,
          mobile: 'value',
        },
      ]}
      rows={status.daily}
      getRowId={(p) => p.date}
    />
  );

  return (
    <ChartFrame
      title="Saldo dia a dia"
      subtitle={`${capitalize(formatMonthName(current.month))} · só o mês em andamento`}
      summary={chartSummary(status, current)}
      legend={legend}
      legendPlacement="top"
      table={table}
      footer={<ChartFooter current={current} />}
      className={className}
    >
      <BalanceChart
        points={status.daily}
        today={status.today}
        lowest={current.lowest}
        recoversOn={current.recoversOn}
      />
    </ChartFrame>
  );
}
