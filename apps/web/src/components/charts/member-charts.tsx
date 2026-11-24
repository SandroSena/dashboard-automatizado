import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MoneyText } from '@/components/ui/money-text';
import { formatMoney, formatMonthAxis } from '@/lib/format';
import { cn } from '@/lib/utils';
import { gridProps, seriesColor, xAxisProps, yAxisProps } from './chart-theme';
import { makeMoneyTooltip, moneyTick } from './money-tooltip';

/** Membro numa série do casal: chave estável, rótulo do ponto de vista de quem vê e cor fixa. */
export interface MemberSeries {
  userId: string;
  /** "Você", "Laura", "Laura (ex-membro)". */
  label: string;
  order: 1 | 2;
}

const memberColor = (order: 1 | 2) => (order === 1 ? seriesColor.memberA : seriesColor.memberB);
const memberBg = { 1: 'bg-member-a', 2: 'bg-member-b' } as const;

export interface MemberMonthPoint {
  month: string;
  /** Centavos pagos por `userId`. */
  paid: Record<string, number>;
}

/** "Quem pagou, mês a mês": barras agrupadas por pessoa (cores member-a/b + legenda com nome). */
export function MemberMonthlyBars({
  data,
  members,
}: {
  data: readonly MemberMonthPoint[];
  members: readonly MemberSeries[];
}) {
  const rows = data.map((d) => ({
    month: d.month,
    ...Object.fromEntries(members.map((m) => [m.userId, d.paid[m.userId] ?? 0])),
  }));
  const Tip = makeMoneyTooltip(
    Object.fromEntries(
      members.map((m) => [m.userId, { label: m.label, color: memberColor(m.order) }]),
    ),
  );
  return (
    <div className="h-56 w-full" data-testid="member-monthly-chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="month" tickFormatter={formatMonthAxis} {...xAxisProps} />
          <YAxis tickFormatter={moneyTick} tickCount={4} {...yAxisProps} />
          <Tooltip content={Tip} cursor={{ fill: 'var(--color-interaction-hover)' }} />
          {members.map((m) => (
            <Bar
              key={m.userId}
              dataKey={m.userId}
              name={m.label}
              fill={memberColor(m.order)}
              maxBarSize={18}
              // Sem animação: ao re-medir (rotação, folha, captura de página inteira) a animação
              // recomeçava do zero e as barras sumiam no 360 (parecer Fase 3, bloqueante 1).
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export interface MemberCategoryItem {
  id: string;
  name: string;
  totalCents: number;
  paid: Record<string, number>;
}

/**
 * "Por categoria": uma barra por categoria dividida por quem pagou (cores fixas de membro).
 * HTML acessível: o total vem em texto e cada pessoa tem valor no leitor de tela.
 */
export function MemberCategoryBars({
  items,
  members,
  className,
}: {
  items: readonly MemberCategoryItem[];
  members: readonly MemberSeries[];
  className?: string;
}) {
  const max = Math.max(...items.map((i) => i.totalCents), 0) || 1;
  return (
    <ul className={cn('flex flex-col', className)}>
      {items.map((item) => (
        <li
          key={item.id}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-1.5 tablet:grid-cols-[8rem_minmax(0,1fr)_6.5rem] wide:grid-cols-[10rem_minmax(0,1fr)_6.5rem]"
        >
          <span className="line-clamp-2 text-body leading-tight text-text" title={item.name}>
            {item.name}
          </span>
          <span
            aria-hidden="true"
            className="col-span-2 row-start-2 mt-1 flex h-2.5 gap-0.5 tablet:col-span-1 tablet:row-start-auto tablet:mt-0"
          >
            {members.map((m) => {
              const cents = item.paid[m.userId] ?? 0;
              if (cents <= 0) return null;
              return (
                <span
                  key={m.userId}
                  title={`${m.label}: ${formatMoney(cents)}`}
                  className={cn('block h-full rounded-xs', memberBg[m.order])}
                  style={{ width: `${String((cents / max) * 100)}%` }}
                />
              );
            })}
          </span>
          <span className="text-right">
            <MoneyText cents={item.totalCents} className="text-body font-medium text-text" />
            <span className="sr-only">
              {' '}
              (
              {members
                .map((m) => `${m.label}: ${formatMoney(item.paid[m.userId] ?? 0)}`)
                .join(', ')}
              )
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
