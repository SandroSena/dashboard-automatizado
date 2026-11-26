import { AlertDialog as AlertDialogPrimitive } from 'radix-ui';
import { useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { FormAlert } from './form-alert';

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  /** Rótulo da ação ("Excluir lançamento"); a primária vem por último, à direita. */
  confirmLabel: string;
  cancelLabel?: string;
  /**
   * Só a ação principal (ex.: "Entendi", quando não há nada a confirmar): sem "Cancelar", com o
   * foco inicial nela. Esc continua fechando.
   */
  hideCancel?: boolean;
  /** `danger` para ações destrutivas. */
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
  loading?: boolean;
  /** Desabilita a confirmação (ex.: e-mail ainda não digitado). */
  confirmDisabled?: boolean;
  /** Erro do servidor ao confirmar. */
  error?: string;
  /** Conteúdo extra entre a descrição e as ações (ex.: escolha "só esta / esta e as próximas"). */
  children?: ReactNode;
}

/**
 * Confirmação (Radix AlertDialog, `role="alertdialog"`): foco inicial em "Cancelar", Esc
 * cancela; a ação fica com o tom `danger` quando destrói dados (design-system §12, Dialog).
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancelar',
  hideCancel = false,
  tone = 'danger',
  onConfirm,
  loading = false,
  confirmDisabled = false,
  error,
  children,
}: ConfirmDialogProps) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay className="fixed inset-0 z-50 bg-scrim data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out" />
        <AlertDialogPrimitive.Content
          data-slot="overlay"
          {...(hideCancel
            ? {
                onOpenAutoFocus: (e: Event) => {
                  e.preventDefault();
                  confirmRef.current?.focus();
                },
              }
            : {})}
          className={cn(
            'fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-var(--space-400))] w-[calc(100%-var(--space-400))] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto',
            'rounded-overlay border border-border bg-surface-overlay p-6 text-text shadow-overlay',
            'data-[state=open]:animate-dialog-in data-[state=closed]:animate-dialog-out',
          )}
        >
          <div className="flex flex-col gap-1">
            <AlertDialogPrimitive.Title className="font-display text-section text-text opsz-section">
              {title}
            </AlertDialogPrimitive.Title>
            <AlertDialogPrimitive.Description asChild>
              <div className="text-body text-text-subtle">{description}</div>
            </AlertDialogPrimitive.Description>
          </div>
          {children}
          {error ? (
            <FormAlert tone="error" title="Não deu certo">
              {error}
            </FormAlert>
          ) : null}
          <div className="flex flex-col-reverse gap-2 tablet:flex-row tablet:justify-end">
            {hideCancel ? null : (
              <AlertDialogPrimitive.Cancel asChild>
                <Button variant="secondary">{cancelLabel}</Button>
              </AlertDialogPrimitive.Cancel>
            )}
            <Button
              ref={confirmRef}
              variant={tone === 'danger' ? 'danger' : 'primary'}
              loading={loading}
              disabled={confirmDisabled}
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          </div>
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  );
}
