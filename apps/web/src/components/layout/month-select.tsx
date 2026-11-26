import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton } from '@/components/ui/icon-button';
import { Select, type SelectOption, type SelectOptionGroup } from '@/components/ui/select';
import { addMonths, formatMonthTitle, recentMonths, type YearMonth } from '@/lib/format';
import { cn } from '@/lib/utils';

export const ALL_MONTHS = 'todos';

export interface MonthSelectProps {
  /** Mês escolhido (`YYYY-MM`) ou `todos` (quando `allowAll`). */
  value: string;
  onValueChange: (value: string) => void;
  /** Mês corrente em São Paulo: a lista vai dele para trás. */
  currentMonth: YearMonth;
  /**
   * Último mês oferecido (`maxSelectableMonth` de `GET /api/dashboard/month-range`, já limitado
   * pela API). Depois do corrente, os meses futuros entram no grupo "Próximos meses".
   */
  maxMonth?: YearMonth | undefined;
  /** Quantos meses oferecer do corrente para trás (padrão: 13, o ano + o mesmo mês de antes). */
  count?: number;
  /** Inclui "Todo o período" (lista de lançamentos). */
  allowAll?: boolean;
  label?: string;
  labelHidden?: boolean;
  className?: string;
}

const option = (m: YearMonth): SelectOption => ({ value: m, label: formatMonthTitle(m) });

/** Meses depois do corrente até `max` (o mais distante primeiro). */
function futureMonths(current: YearMonth, max: YearMonth | undefined): YearMonth[] {
  const months: YearMonth[] = [];
  if (!max) return months;
  for (let m = max; m > current; m = addMonths(m, -1)) months.push(m);
  return months;
}

/**
 * Seletor de mês ("novembro de 2026"); o valor vive na URL (`?mes=`). Com meses futuros (Fase 6,
 * opção A), a lista ganha três grupos com título — "Próximos meses", "Este mês" e "Meses
 * anteriores" —, do mais novo para o mais antigo; sem nenhum, fica como antes (sem grupo vazio).
 * O botão mostra só o mês: quem avisa que é futuro é a faixa do painel.
 */
export function MonthSelect({
  value,
  onValueChange,
  currentMonth,
  maxMonth,
  count = 13,
  allowAll = false,
  label = 'Mês',
  labelHidden = true,
  className,
}: MonthSelectProps) {
  const future = futureMonths(currentMonth, maxMonth);
  const past = recentMonths(currentMonth, count).slice(1);
  // Um mês fora da janela (link antigo ou além do que a API oferece) continua aparecendo.
  const known = [...future, currentMonth, ...past];
  if (value !== ALL_MONTHS && !known.includes(value) && /^\d{4}-\d{2}$/.test(value)) {
    if (value > currentMonth) {
      future.push(value);
      future.sort((a, b) => b.localeCompare(a));
    } else {
      past.push(value);
    }
  }
  const all: SelectOption[] = allowAll ? [{ value: ALL_MONTHS, label: 'Todo o período' }] : [];
  const options: (SelectOption | SelectOptionGroup)[] =
    future.length === 0
      ? [...all, option(currentMonth), ...past.map(option)]
      : [
          ...all,
          { group: 'Próximos meses', hint: 'com parcelas lançadas', options: future.map(option) },
          { group: 'Este mês', options: [option(currentMonth)] },
          { group: 'Meses anteriores', options: past.map(option) },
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

export interface MonthStepperProps extends Omit<MonthSelectProps, 'allowAll' | 'className'> {
  /**
   * Primeiro mês com lançamento no contexto (`firstMonth` de `month-range`): a seta ‹ para nele
   * (antes disso não há nada). Sem ele, para no mais antigo da lista do seletor.
   */
  minMonth?: YearMonth | null | undefined;
  className?: string;
  selectClassName?: string;
  /**
   * Ponteiro ou foco numa seta: o mês de destino pode ser pré-carregado (o painel já busca os
   * números antes do clique).
   */
  onPreview?: (month: YearMonth) => void;
}

/**
 * Seletor de mês com setas ‹ › (Fase 7, opção A): a seta da frente para no último mês que o
 * seletor oferece (o corrente ou o último mês futuro com lançamento, ADR 0024); a de trás, no
 * primeiro mês com lançamento. As setas têm nome com o mês de destino.
 */
export function MonthStepper({
  value,
  onValueChange,
  currentMonth,
  maxMonth,
  minMonth,
  count = 13,
  className,
  selectClassName,
  onPreview,
  ...rest
}: MonthStepperProps) {
  const oldestListed = addMonths(currentMonth, -(count - 1));
  // A seta de trás nunca passa do que a lista oferece; com o 1º mês conhecido, para nele.
  const floor = minMonth && minMonth > oldestListed ? minMonth : oldestListed;
  const ceiling = maxMonth && maxMonth > currentMonth ? maxMonth : currentMonth;
  const prev = addMonths(value, -1);
  const next = addMonths(value, 1);
  return (
    <div className={cn('flex min-w-0 items-center gap-1', className)}>
      <IconButton
        variant="secondary"
        label={`Mês anterior: ${formatMonthTitle(prev)}`}
        icon={<ChevronLeft />}
        disabled={value <= floor}
        onClick={() => {
          onValueChange(prev);
        }}
        onPointerEnter={() => onPreview?.(prev)}
        onFocus={() => onPreview?.(prev)}
      />
      <MonthSelect
        value={value}
        onValueChange={onValueChange}
        currentMonth={currentMonth}
        maxMonth={maxMonth}
        count={count}
        className={cn('min-w-0 flex-1', selectClassName)}
        {...rest}
      />
      <IconButton
        variant="secondary"
        label={`Próximo mês: ${formatMonthTitle(next)}`}
        icon={<ChevronRight />}
        disabled={value >= ceiling}
        onClick={() => {
          onValueChange(next);
        }}
        onPointerEnter={() => onPreview?.(next)}
        onFocus={() => onPreview?.(next)}
      />
    </div>
  );
}
