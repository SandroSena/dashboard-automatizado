import { CalendarDays } from 'lucide-react';
import { Select } from '@/components/ui/select';
import { formatMonthTitle, recentMonths, type YearMonth } from '@/lib/format';

export const ALL_MONTHS = 'todos';

export interface MonthSelectProps {
  /** Mês escolhido (`YYYY-MM`) ou `todos` (quando `allowAll`). */
  value: string;
  onValueChange: (value: string) => void;
  /** Mês corrente em São Paulo: a lista vai dele para trás. */
  currentMonth: YearMonth;
  /** Quantos meses oferecer (padrão: 13, o ano + o mesmo mês do ano anterior). */
  count?: number;
  /** Inclui "Todo o período" (lista de lançamentos). */
  allowAll?: boolean;
  label?: string;
  labelHidden?: boolean;
  className?: string;
}

/** Seletor de mês ("novembro de 2026"); o valor vive na URL (`?mes=`). */
export function MonthSelect({
  value,
  onValueChange,
  currentMonth,
  count = 13,
  allowAll = false,
  label = 'Mês',
  labelHidden = true,
  className,
}: MonthSelectProps) {
  const months = recentMonths(currentMonth, count);
  // Um mês fora da janela (link antigo) continua aparecendo como opção.
  if (value !== ALL_MONTHS && !months.includes(value) && /^\d{4}-\d{2}$/.test(value)) {
    months.push(value);
  }
  const options = [
    ...(allowAll ? [{ value: ALL_MONTHS, label: 'Todo o período' }] : []),
    ...months.map((m) => ({ value: m, label: formatMonthTitle(m) })),
  ];
  return (
    <Select
      label={label}
      labelHidden={labelHidden}
      options={options}
      value={value}
      onValueChange={onValueChange}
      icon={<CalendarDays className="size-4" />}
      className={className ?? 'w-52'}
    />
  );
}
