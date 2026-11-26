import { CircleAlert, RotateCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';

export interface LoadErrorProps {
  /** Frase curta: "Não foi possível carregar os lançamentos." */
  message: string;
  /** Detalhe (mensagem da API), em texto de apoio. */
  detail?: ReactNode;
  onRetry: () => void;
  /** `page`: erro da tela inteira (frase em Fraunces); `block`: dentro de um bloco. */
  size?: 'page' | 'block';
  className?: string;
}

/**
 * Erro ao carregar (redesenho premium, Fase 3): frase curta + "Tentar de novo", direto no papel
 * — sem caixa, como os vazios, mas com o ícone de erro em `negative` antes da frase (para não
 * parecer um estado vazio). Anunciado (`role="alert"`).
 */
export function LoadError({ message, detail, onRetry, size = 'block', className }: LoadErrorProps) {
  return (
    <div
      role="alert"
      className={cn('flex flex-col items-start gap-3 py-4', size === 'page' && 'py-6', className)}
    >
      {/* Ícone de erro antes da frase (sem caixa): não confunde com um estado vazio. */}
      <div className="flex items-start gap-2">
        <CircleAlert
          aria-hidden="true"
          className={cn(
            'shrink-0 text-negative',
            size === 'page' ? 'mt-1 size-(--size-icon-lg)' : 'mt-0.5 size-(--size-icon-md)',
          )}
        />
        <div className="flex min-w-0 flex-col gap-1">
          <p
            className={cn(
              'text-text',
              size === 'page' ? 'font-display text-section opsz-section' : 'text-body',
            )}
          >
            {message}
          </p>
          {detail ? <p className="text-body-sm text-text-subtle">{detail}</p> : null}
        </div>
      </div>
      <Button
        variant="secondary"
        size="sm"
        icon={<RotateCw aria-hidden="true" />}
        onClick={onRetry}
      >
        Tentar de novo
      </Button>
    </div>
  );
}
