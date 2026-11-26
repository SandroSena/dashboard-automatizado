import { CalendarClock } from 'lucide-react';
import { formatMonthTitle, type YearMonth } from '@/lib/format';
import { cn } from '@/lib/utils';
import { textLinkClass } from '@/components/ui/text-link';

export interface FutureMonthNoticeProps {
  /** Mês corrente (o atalho "Ir para novembro de 2026"). */
  currentMonth: YearMonth;
  onGoToCurrent: () => void;
  className?: string;
}

/**
 * Faixa do painel num mês futuro (Fase 6, opção A): borda na cor de destaque, sem tom de
 * alerta, com o atalho para voltar ao mês atual. Aparece quando a API diz `monthStatus:
 * 'future'`; é anunciada ao trocar de mês (`role="status"`).
 */
export function FutureMonthNotice({
  currentMonth,
  onGoToCurrent,
  className,
}: FutureMonthNoticeProps) {
  return (
    <div
      role="status"
      className={cn(
        // Sem fundo (§21): só o fio e o ícone, como o `FormAlert`.
        'flex gap-3 border-l-(length:--size-rule-width) border-accent py-1 pl-3',
        className,
      )}
    >
      <CalendarClock
        aria-hidden="true"
        className="mt-0.5 size-(--size-icon-md) shrink-0 text-accent"
      />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-body font-semibold text-text">
          Mês futuro: aqui só aparece o que já foi lançado, como parcelas.
        </p>
        <button
          type="button"
          onClick={onGoToCurrent}
          className={cn(textLinkClass, 'self-start text-body-sm')}
        >
          Ir para {formatMonthTitle(currentMonth)}
        </button>
      </div>
    </div>
  );
}
