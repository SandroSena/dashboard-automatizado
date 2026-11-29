import { X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { useRef, type ReactNode } from 'react';
import { DESKTOP_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { LoadingIsolation } from './skeleton';
import { IconButton } from './icon-button';

export interface SidePanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Título (vira o nome do diálogo e recebe o foco ao abrir). */
  title: ReactNode;
  /** Sobretítulo em caixa alta ("Compra parcelada"). */
  overline?: string;
  /** Ação à esquerda do "Fechar" (ex.: "← Parcela 3"). */
  back?: ReactNode;
  /** Linha logo abaixo do título (ex.: categoria · pagamento · contexto). */
  meta?: ReactNode;
  children: ReactNode;
  /** `auto` segue o breakpoint desktop (1024px); fixe para stories/testes. */
  layout?: 'auto' | 'panel' | 'sheet';
  className?: string;
}

/**
 * Painel lateral (Fase 6): 560px à direita no desktop (`--size-overlay-panel`) e folha
 * inferior no celular — Radix Dialog, foco preso, o foco vai para o título ao abrir e Esc fecha
 * (devolvendo o foco a quem abriu). No escuro, elevação por cor (`surface-overlay`).
 */
export function SidePanel({
  open,
  onOpenChange,
  title,
  overline,
  back,
  meta,
  children,
  layout = 'auto',
  className,
}: SidePanelProps) {
  const desktopQuery = useMediaQuery(DESKTOP_QUERY, true);
  const panel = layout === 'auto' ? desktopQuery : layout === 'panel';
  const titleRef = useRef<HTMLHeadingElement>(null);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <LoadingIsolation>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-scrim data-[state=open]:animate-fade-in data-[state=closed]:animate-scrim-sheet-out" />
          <DialogPrimitive.Content
            data-slot="overlay"
            aria-describedby={undefined}
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              titleRef.current?.focus();
            }}
            className={cn(
              'fixed z-50 flex flex-col bg-surface-overlay text-text shadow-overlay',
              panel
                ? 'inset-y-0 right-0 w-(--size-overlay-panel) max-w-full border-l border-border data-[state=open]:animate-panel-in data-[state=closed]:animate-panel-out'
                : 'inset-x-0 bottom-0 max-h-[92dvh] rounded-t-sheet border-t border-border pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] data-[state=open]:animate-sheet-in data-[state=closed]:animate-sheet-out',
              className,
            )}
          >
            {/* Sem alça na folha: ela não arrasta (auditoria M3); fecha pelo X, que no toque tem
              40px. */}
            <div
              className={cn('flex items-center gap-2 px-4 tablet:px-6', panel ? 'pt-3' : 'pt-2')}
            >
              {back}
              <DialogPrimitive.Close asChild>
                <IconButton
                  label="Fechar"
                  icon={<X />}
                  size={panel ? 'md' : 'lg'}
                  className={cn('ml-auto', !panel && '-mr-2')}
                  hideTooltip
                />
              </DialogPrimitive.Close>
            </div>
            <div className="flex flex-col gap-1 px-4 pb-3 tablet:px-6">
              {overline ? (
                <p className="text-overline text-text-subtle uppercase">{overline}</p>
              ) : null}
              <DialogPrimitive.Title
                ref={titleRef}
                tabIndex={-1}
                // Alvo de foco programático (como o <main> do shell): fora da ordem do Tab.
                className="font-display text-title text-text outline-none opsz-display"
              >
                {title}
              </DialogPrimitive.Title>
              {meta}
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pb-6 tablet:px-6">
              {children}
            </div>
          </DialogPrimitive.Content>
        </LoadingIsolation>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
