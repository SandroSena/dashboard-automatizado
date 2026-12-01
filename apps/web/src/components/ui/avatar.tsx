import { useCallback, useState, type ComponentProps } from 'react';
import { initialsOf } from '@/lib/greeting';
import { cn } from '@/lib/utils';

export type MemberOrder = 1 | 2;

export interface AvatarProps extends Omit<ComponentProps<'span'>, 'children'> {
  displayName: string;
  /** Ordem de entrada no casal (1 = member-a, 2 = member-b). Fora de um casal: 1. */
  member?: MemberOrder;
  /**
   * Foto de perfil (`avatarUrl` da API). Ausente/`null` → iniciais. Enquanto carrega, as
   * iniciais seguem visíveis; se a imagem falhar, elas ficam (nunca um ícone quebrado).
   */
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
}

const sizeClass = {
  sm: 'size-8 text-label',
  md: 'size-10 text-body',
  lg: 'size-16 text-section',
} as const;

/** Lado em CSS px de cada tamanho (atributos `width`/`height` da foto: coerentes com a caixa). */
const sizePx = { sm: 32, md: 40, lg: 64 } as const;

/**
 * Círculo da pessoa: foto quando houver, senão iniciais na cor fixa do membro (texto
 * `on-member`). Decorativo por padrão (o nome está sempre escrito ao lado).
 */
export function Avatar({
  displayName,
  member = 1,
  src,
  size = 'md',
  className,
  ...props
}: AvatarProps) {
  return (
    <span
      aria-hidden="true"
      data-avatar=""
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-sans font-semibold text-on-member select-none',
        member === 1 ? 'bg-member-a' : 'bg-member-b',
        sizeClass[size],
        className,
      )}
      {...props}
    >
      {initialsOf(displayName)}
      {/* `key`: foto nova (o `?v=` muda a cada troca) recomeça o estado de carga/erro. */}
      {src ? <AvatarImage key={src} src={src} px={sizePx[size]} /> : null}
    </span>
  );
}

type LoadState = 'loading' | 'loaded' | 'failed';

/**
 * A foto entra por cima das iniciais só depois de decodificada (opacidade 0 → 1 com o token de
 * hover; sem movimento). Imagem já em cache aparece direto (sem piscar as iniciais). Falhou →
 * sai do DOM e as iniciais continuam. Nada de `transform`/`image-rendering`/filtro na foto: o
 * navegador reduz os 512px do arquivo direto para o tamanho do círculo × densidade da tela.
 */
function AvatarImage({ src, px }: { src: string; px: number }) {
  const [state, setState] = useState<LoadState>('loading');
  // Imagem do cache pode chegar completa antes do `onLoad` ser ouvido.
  const ref = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth > 0) setState('loaded');
  }, []);

  if (state === 'failed') return null;
  return (
    <img
      ref={ref}
      src={src}
      alt=""
      width={px}
      height={px}
      decoding="async"
      draggable={false}
      data-state={state}
      onLoad={() => {
        setState('loaded');
      }}
      onError={() => {
        setState('failed');
      }}
      className={cn(
        'transition-fast absolute inset-0 size-full rounded-full object-cover',
        // Contorno fino por dentro: foto clara não se dissolve no papel (nem escura na tinta).
        'outline-1 -outline-offset-1 outline-border outline-solid',
        state === 'loaded' ? 'opacity-100' : 'opacity-0',
      )}
    />
  );
}
