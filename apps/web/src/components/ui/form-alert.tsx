import { CircleAlert, Info, TriangleAlert } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type FormAlertTone = 'error' | 'warning' | 'info';

export interface FormAlertProps extends Omit<ComponentProps<'div'>, 'title'> {
  tone?: FormAlertTone;
  title: string;
  children?: ReactNode;
}

const toneClass: Record<FormAlertTone, { bar: string; icon: ReactNode }> = {
  error: {
    // Erro pesa um pouco mais (3px, token próprio — a régua de 2px não muda).
    bar: 'border-l-(length:--size-alert-bar) border-negative',
    icon: <CircleAlert aria-hidden="true" className="text-negative" />,
  },
  warning: {
    bar: 'border-warning',
    icon: <TriangleAlert aria-hidden="true" className="text-warning" />,
  },
  info: { bar: 'border-accent', icon: <Info aria-hidden="true" className="text-accent" /> },
};

/**
 * Aviso de formulário editorial: fio vertical de 2px na cor do tom + ícone + texto (nunca só
 * cor). `error` é anunciado (`role="alert"`); passe `tabIndex={-1}` e um `ref` para levar o foco
 * até ele após um envio com erro (padrão "resumo de erros" do GOV.UK).
 */
export function FormAlert({
  tone = 'error',
  title,
  children,
  className,
  ...props
}: FormAlertProps) {
  const t = toneClass[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        // Sem caixa (Fase 3 premium): só o fio de 2px na cor do tom, direto no papel — nos dois
        // temas (no escuro, só overlays ganham tom).
        'focus-ring flex gap-3 border-l-(length:--size-rule-width) py-1 pl-3',
        '[&>svg]:mt-0.5 [&>svg]:size-(--size-icon-md) [&>svg]:shrink-0',
        t.bar,
        className,
      )}
      {...props}
    >
      {t.icon}
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-body font-semibold text-text">{title}</p>
        {children ? <div className="text-body-sm text-text">{children}</div> : null}
      </div>
    </div>
  );
}
