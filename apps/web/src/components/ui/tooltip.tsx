import { Tooltip as TooltipPrimitive } from 'radix-ui';
import { createContext, useContext, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Atraso do primeiro tooltip (spec do Tooltip). */
export const TOOLTIP_DELAY_MS = 150;
/**
 * Janela em que o próximo tooltip abre na hora e sem animação (`data-state=instant-open`):
 * percorrer uma barra de ícones não espera nem anima de novo (ADR 0026).
 */
export const TOOLTIP_SKIP_DELAY_MS = 300;

/** Marca que já há um Provider acima: o atalho `<Tooltip>` passa a compartilhá-lo. */
const ProviderMounted = createContext(false);

export function TooltipProvider({
  delayDuration = TOOLTIP_DELAY_MS,
  skipDelayDuration = TOOLTIP_SKIP_DELAY_MS,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Provider>) {
  return (
    <ProviderMounted.Provider value={true}>
      <TooltipPrimitive.Provider
        delayDuration={delayDuration}
        skipDelayDuration={skipDelayDuration}
        {...props}
      />
    </ProviderMounted.Provider>
  );
}

export const TooltipRoot = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export function TooltipContent({
  className,
  sideOffset = 6,
  children,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        // `data-slot`: o globals.css tira a animação de saída quando o próximo abre na hora.
        data-slot="tooltip"
        sideOffset={sideOffset}
        className={cn(
          'z-50 max-w-72 rounded-overlay border border-border bg-surface-overlay px-2 py-1',
          'text-body-sm text-text shadow-overlay',
          // Só o primeiro (após o atraso) anima; `instant-open` aparece na hora.
          'origin-(--radix-tooltip-content-transform-origin) data-[state=delayed-open]:animate-popover-in data-[state=closed]:animate-popover-out',
          className,
        )}
        {...props}
      >
        {children}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}

export interface TooltipProps {
  /** Texto do tooltip — nunca o único lugar de uma informação. */
  content: ReactNode;
  children: ReactNode;
  side?: ComponentProps<typeof TooltipPrimitive.Content>['side'];
  /** Controle externo (stories/testes). */
  open?: boolean;
  defaultOpen?: boolean;
}

/**
 * Atalho: `<Tooltip content="Buscar"><IconButton … /></Tooltip>`. Usa o Provider da raiz
 * (`app.tsx`) quando existe — é ele que faz os tooltips seguintes abrirem na hora; sem
 * Provider acima (testes isolados), traz o próprio.
 */
export function Tooltip({ content, children, side = 'bottom', open, defaultOpen }: TooltipProps) {
  const shared = useContext(ProviderMounted);
  const tooltip = (
    <TooltipRoot open={open} defaultOpen={defaultOpen}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side}>{content}</TooltipContent>
    </TooltipRoot>
  );
  return shared ? tooltip : <TooltipProvider>{tooltip}</TooltipProvider>;
}
