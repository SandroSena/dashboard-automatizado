import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { Toast as ToastPrimitive } from 'radix-ui';
import { create } from 'zustand';
import { cn } from '@/lib/utils';
import { iconButtonVariants } from './icon-button';

export type ToastTone = 'info' | 'success' | 'error';

export interface ToastOptions {
  title: string;
  description?: string;
  tone?: ToastTone;
  /** Ação opcional, ex.: { label: 'Desfazer', onClick } — `altText` descreve como fazer sem o toast. */
  action?: { label: string; altText: string; onClick: () => void };
  /** Padrão 5s; pausa no hover/foco (Radix). */
  duration?: number;
}

interface ToastItem extends ToastOptions {
  id: number;
}

interface ToastState {
  toasts: ToastItem[];
  push: (t: ToastOptions) => number;
  dismiss: (id: number) => void;
}

let nextId = 1;

export const useToastStore = create<ToastState>()((set) => ({
  toasts: [],
  push: (t) => {
    const id = nextId++;
    set((s) => ({ toasts: [...s.toasts, { ...t, id }] }));
    return id;
  },
  dismiss: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
}));

/** Dispara um toast de qualquer lugar: `toast({ title: 'Lançamento excluído', action })`. */
export function toast(options: ToastOptions): number {
  return useToastStore.getState().push(options);
}

const toneIcon = {
  info: <Info aria-hidden="true" className="size-5 text-text-subtle" />,
  success: <CircleCheck aria-hidden="true" className="size-5 text-positive" />,
  error: <CircleAlert aria-hidden="true" className="size-5 text-negative" />,
} as const;

export const TOAST_DURATION_MS = 5000;

/**
 * Montar uma vez na raiz. Canto inferior direito no desktop, topo no mobile;
 * `surface-overlay`, ícone + texto + ação opcional. Anunciado com `role="status"`.
 */
export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);
  return (
    <ToastPrimitive.Provider
      duration={TOAST_DURATION_MS}
      // O Radix dispensa só por distância (padrão 50px): um peteleco curto já basta (auditoria B3).
      swipeThreshold={32}
      label="Notificação"
      swipeDirection="right"
    >
      {toasts.map((t) => (
        <ToastPrimitive.Root
          key={t.id}
          type="background"
          duration={t.duration}
          onOpenChange={(open) => {
            if (!open) dismiss(t.id);
          }}
          className={cn(
            'grid grid-cols-[auto_1fr_auto] items-start gap-3 rounded-overlay border border-border bg-surface-overlay p-3 text-text shadow-overlay',
            // Mora em cima no celular e embaixo no desktop: entra e sai pela mesma borda.
            // O fim do arraste tem saída própria (exclusiva, para não depender da ordem do CSS).
            'data-[state=open]:animate-toast-in-top not-data-[swipe=end]:data-[state=closed]:animate-toast-out-top',
            'desktop:data-[state=open]:animate-toast-in desktop:not-data-[swipe=end]:data-[state=closed]:animate-toast-out',
            'data-[swipe=move]:translate-x-(--radix-toast-swipe-move-x) data-[swipe=end]:animate-toast-swipe-out',
          )}
        >
          <span className="pt-0.5">{toneIcon[t.tone ?? 'info']}</span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <ToastPrimitive.Title className="line-clamp-2 text-body font-semibold break-words">
              {t.title}
            </ToastPrimitive.Title>
            {t.description ? (
              <ToastPrimitive.Description className="text-body-sm text-text-subtle">
                {t.description}
              </ToastPrimitive.Description>
            ) : null}
            {t.action ? (
              <ToastPrimitive.Action
                altText={t.action.altText}
                onClick={t.action.onClick}
                className="focus-ring mt-1 self-start rounded-sm text-body-sm font-semibold text-accent underline-offset-4 hover:underline"
              >
                {t.action.label}
              </ToastPrimitive.Action>
            ) : null}
          </div>
          <ToastPrimitive.Close
            aria-label="Fechar notificação"
            className={cn(iconButtonVariants({ size: 'md' }), 'size-8 [&_svg]:size-4')}
          >
            <X aria-hidden="true" />
          </ToastPrimitive.Close>
        </ToastPrimitive.Root>
      ))}
      <ToastPrimitive.Viewport
        className={cn(
          'fixed inset-x-0 top-0 z-100 flex flex-col gap-2 p-4 pt-[max(var(--space-200),env(safe-area-inset-top,0px))] outline-none',
          'desktop:pt-4 desktop:pb-[max(var(--space-200),env(safe-area-inset-bottom,0px))]',
          'desktop:top-auto desktop:right-0 desktop:bottom-0 desktop:left-auto desktop:w-96',
        )}
      />
    </ToastPrimitive.Provider>
  );
}
