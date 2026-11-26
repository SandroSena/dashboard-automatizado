import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LayoutDashboard } from 'lucide-react';
import { Popover as PopoverPrimitive } from 'radix-ui';
import { useId, type RefObject } from 'react';
import { Button } from '@/components/ui/button';
import type { MeResponse } from '@repo/shared';
import { dismissDashboardHint, meQueryOptions, sessionKeys } from '@/lib/session';
import { cn } from '@/lib/utils';

export interface EditPanelButtonProps {
  onClick: () => void;
  buttonRef: RefObject<HTMLButtonElement | null>;
  disabled?: boolean;
  className?: string;
}

/** Dispensa a dica (otimista: some na hora; a conta guarda para não voltar). */
function useDismissHint() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: dismissDashboardHint,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: sessionKeys.me });
      const previous = queryClient.getQueryData<MeResponse>(sessionKeys.me);
      if (previous) {
        queryClient.setQueryData<MeResponse>(sessionKeys.me, {
          ...previous,
          dashboardHintDismissedAt: new Date().toISOString(),
        });
      }
      return { previous };
    },
    onError: (_error, _vars, context) => {
      // Sem rede: a dica volta na próxima visita (nada se perde).
      if (context?.previous) queryClient.setQueryData(sessionKeys.me, context.previous);
    },
    onSuccess: (me) => {
      queryClient.setQueryData(sessionKeys.me, me);
    },
  });
}

/**
 * "Editar painel" (secundário, ao lado do mês) + a dica de primeiro uso, que aparece uma única
 * vez apontando para o botão. "Experimentar" abre a edição; "Agora não"/Esc fecham e a conta
 * guarda (não volta mais). A dica não rouba o foco ao aparecer.
 */
export function EditPanelButton({ onClick, buttonRef, disabled, className }: EditPanelButtonProps) {
  const me = useQuery(meQueryOptions);
  const dismiss = useDismissHint();
  const showHint = me.data?.dashboardHintDismissedAt === null && !dismiss.isPending;
  const titleId = useId();
  const descId = useId();

  const close = (focusButton: boolean) => {
    dismiss.mutate();
    if (focusButton) buttonRef.current?.focus();
  };

  const button = (
    <Button
      ref={buttonRef}
      variant="secondary"
      icon={<LayoutDashboard aria-hidden="true" />}
      aria-label="Editar painel"
      disabled={disabled}
      onClick={() => {
        if (showHint) dismiss.mutate();
        onClick();
      }}
      className={className}
    >
      <span className="tablet:hidden">Editar</span>
      <span className="hidden tablet:inline">Editar painel</span>
    </Button>
  );

  return (
    <PopoverPrimitive.Root open={showHint}>
      <PopoverPrimitive.Anchor asChild>{button}</PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="bottom"
          align="end"
          sideOffset={8}
          collisionPadding={16}
          aria-labelledby={titleId}
          aria-describedby={descId}
          // Aparece sozinha ao carregar: não tira o foco de onde a pessoa está.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
          }}
          onEscapeKeyDown={() => {
            close(true);
          }}
          // Clicar fora não dispensa: a pessoa escolhe "Agora não" ou "Experimentar".
          onInteractOutside={(e) => {
            e.preventDefault();
          }}
          className={cn(
            'z-40 flex w-72 flex-col gap-2 rounded-overlay border border-border bg-surface-overlay p-4 text-text shadow-overlay',
            'origin-(--radix-popover-content-transform-origin) data-[state=open]:animate-popover-in data-[state=closed]:animate-popover-out',
          )}
        >
          <p className="text-overline text-text-subtle uppercase">Novo</p>
          <h2 id={titleId} className="font-display text-section text-text opsz-section">
            Monte o painel do seu jeito
          </h2>
          <p id={descId} className="text-body-sm text-text-subtle">
            Escolha a ordem dos blocos, o tamanho de cada um e quais aparecem. Dá para voltar ao
            original quando quiser.
          </p>
          <div className="mt-1 flex justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                close(true);
              }}
            >
              Agora não
            </Button>
            <Button
              size="sm"
              onClick={() => {
                dismiss.mutate();
                onClick();
              }}
            >
              Experimentar
            </Button>
          </div>
          <PopoverPrimitive.Arrow className="fill-surface-overlay" />
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
