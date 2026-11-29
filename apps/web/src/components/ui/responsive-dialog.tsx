import type { ReactNode } from 'react';
import { DESKTOP_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './dialog';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './sheet';

export interface ResponsiveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  /** Ação acima do título (ex.: "← Previsto do mês": volta ao painel de onde se veio). */
  back?: ReactNode;
  children: ReactNode;
  /** `auto` segue o breakpoint desktop (1024px); fixe para stories/testes. */
  layout?: 'auto' | 'dialog' | 'sheet';
  /** Largura do diálogo no desktop. */
  size?: 'md' | 'lg';
  className?: string;
}

/**
 * Formulários em overlay: **Dialog** centralizado no desktop e **folha inferior** (Sheet) no
 * mobile — mesmo conteúdo, foco preso, Esc fecha e devolve o foco a quem abriu.
 */
export function ResponsiveDialog({
  open,
  onOpenChange,
  title,
  description,
  back,
  children,
  layout = 'auto',
  size = 'md',
  className,
}: ResponsiveDialogProps) {
  const desktopQuery = useMediaQuery(DESKTOP_QUERY, true);
  const desktop = layout === 'auto' ? desktopQuery : layout === 'dialog';
  const noDescription = description ? {} : { 'aria-describedby': undefined };

  if (desktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className={cn(
            'max-h-[calc(100dvh-var(--space-400))] overflow-y-auto',
            size === 'lg' && 'max-w-2xl',
            className,
          )}
          {...noDescription}
        >
          <DialogHeader>
            {back ? <div className="-mt-2 -ml-3 self-start">{back}</div> : null}
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          {children}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className={cn('max-h-[92dvh]', className)} {...noDescription}>
        <SheetHeader>
          {back ? <div className="-ml-3 self-start">{back}</div> : null}
          <SheetTitle>{title}</SheetTitle>
          {description ? <SheetDescription>{description}</SheetDescription> : null}
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 pb-4">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
