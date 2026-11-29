import { X } from 'lucide-react';
import { Dialog as SheetPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { LoadingIsolation } from './skeleton';
import { IconButton } from './icon-button';

export const Sheet = SheetPrimitive.Root;
export const SheetTrigger = SheetPrimitive.Trigger;
export const SheetClose = SheetPrimitive.Close;

/**
 * Folha inferior (mobile): Radix Dialog ancorado embaixo, raio 12 no topo, `scrim`, curva de
 * gaveta (entra 420ms, sai 260ms; só fade com menos movimento), foco preso e Esc fecha.
 *
 * Fechar: botão X de 40px no canto, fora da rolagem (sempre à mão). A alça saiu: a folha não
 * arrasta e a alça prometia "puxe para baixo" (auditoria M3, decidido em 2026-11-29). O X vem
 * depois do conteúdo no DOM, então o foco inicial continua no 1º campo/botão da folha (numa
 * folha só de links, como o Menu, o Radix não foca link e o foco vai para o X). Quem põe título
 * no topo reserva o canto (o `SheetHeader` já tem `pr-14`).
 */
export function SheetContent({
  className,
  children,
  closeLabel = 'Fechar',
  ...props
}: ComponentProps<typeof SheetPrimitive.Content> & { closeLabel?: string }) {
  return (
    <SheetPrimitive.Portal>
      <LoadingIsolation>
        <SheetPrimitive.Overlay className="fixed inset-0 z-50 bg-scrim data-[state=open]:animate-fade-in data-[state=closed]:animate-scrim-sheet-out" />
        <SheetPrimitive.Content
          data-slot="overlay"
          className={cn(
            'fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col',
            'rounded-t-sheet border-t border-border bg-surface-overlay pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] text-text shadow-overlay',
            'data-[state=open]:animate-sheet-in data-[state=closed]:animate-sheet-out',
            className,
          )}
          {...props}
        >
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pt-3">{children}</div>
          <SheetPrimitive.Close asChild>
            <IconButton
              label={closeLabel}
              icon={<X />}
              size="lg"
              hideTooltip
              className="absolute top-2 right-[calc(--spacing(2)+env(safe-area-inset-right,0px))]"
            />
          </SheetPrimitive.Close>
        </SheetPrimitive.Content>
      </LoadingIsolation>
    </SheetPrimitive.Portal>
  );
}

export function SheetHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('flex flex-col gap-1 px-4 pt-1 pr-14 pb-3', className)} {...props} />;
}

export function SheetTitle({ className, ...props }: ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      className={cn('font-display text-section opsz-section text-text', className)}
      {...props}
    />
  );
}

export function SheetDescription({
  className,
  ...props
}: ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      className={cn('text-body-sm text-text-subtle', className)}
      {...props}
    />
  );
}
