import { Check, LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button, type ButtonProps } from './button';

export type MorphState = 'idle' | 'loading' | 'done';

export interface MorphButtonProps extends Omit<ButtonProps, 'loading' | 'children' | 'icon'> {
  state: MorphState;
  /** Rótulos de cada estado: "Entrar" → "Entrando" → "Pronto". */
  labels: { idle: ReactNode; loading: ReactNode; done: ReactNode };
}

/**
 * Botão com troca de estado (redesenho premium, Fase 3 — protótipo `.morph`): texto → girando →
 * "Pronto", em crossfade com desfoque de 2px e um leve deslocamento (`swap`, ADR 0026). Os três
 * rótulos ocupam a mesma célula da grade, então a largura não pula. Só o estado atual é lido
 * pelo leitor de tela (os outros ficam `aria-hidden`); carregando, `aria-busy` e desabilitado.
 * Menos movimento: só a opacidade.
 */
export function MorphButton({ state, labels, className, disabled, ...props }: MorphButtonProps) {
  const layer = (s: MorphState, content: ReactNode) => (
    <span
      data-morph-layer=""
      aria-hidden={state === s ? undefined : true}
      className="col-start-1 row-start-1 inline-flex items-center justify-center gap-2"
    >
      {content}
    </span>
  );
  return (
    <Button
      {...props}
      disabled={disabled === true || state !== 'idle'}
      aria-busy={state === 'loading' || undefined}
      data-morph={state}
      // Ocupado não é "desabilitado" para o olho: o botão segue com a cor cheia.
      className={cn('grid', state !== 'idle' && 'disabled:opacity-100', className)}
    >
      {layer('idle', labels.idle)}
      {layer(
        'loading',
        <>
          <LoaderCircle
            aria-hidden="true"
            className="motion-safe:animate-spin reduced-motion:animate-[spin_1.6s_linear_infinite]"
          />
          {labels.loading}
        </>,
      )}
      {layer(
        'done',
        <>
          <Check aria-hidden="true" />
          {labels.done}
        </>,
      )}
    </Button>
  );
}
