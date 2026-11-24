import { Check, Copy } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { inputClass } from './text-field';

export interface CopyFieldProps {
  label: string;
  value: string;
  hint?: ReactNode;
  /** Texto monoespaçado (tokens, comandos). */
  mono?: boolean;
  className?: string;
}

/** Copia para a área de transferência; sem a API (contexto inseguro), seleciona o texto. */
export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Campo só leitura + "Copiar" (link de convite, token do Claude, comando). Ao copiar, o botão
 * vira "Copiado" e o leitor de tela ouve a confirmação (`role="status"`).
 */
export function CopyField({ label, value, hint, mono = false, className }: CopyFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');

  useEffect(() => {
    if (status !== 'copied') return;
    const t = window.setTimeout(() => {
      setStatus('idle');
    }, 2500);
    return () => {
      window.clearTimeout(t);
    };
  }, [status]);

  const onCopy = async () => {
    const ok = await copyText(value);
    if (ok) setStatus('copied');
    else {
      inputRef.current?.select();
      setStatus('manual');
    }
  };

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-label text-text">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          ref={inputRef}
          id={id}
          readOnly
          value={value}
          aria-describedby={hint ? hintId : undefined}
          onFocus={(e) => {
            e.currentTarget.select();
          }}
          className={cn(inputClass, 'min-w-0 flex-1', mono && 'font-mono text-body-sm')}
        />
        <Button
          variant="secondary"
          size="lg"
          icon={status === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          onClick={() => {
            void onCopy();
          }}
        >
          {status === 'copied' ? 'Copiado' : 'Copiar'}
        </Button>
      </div>
      {hint ? (
        <div id={hintId} className="text-body-sm text-text-subtle">
          {hint}
        </div>
      ) : null}
      <p role="status" className="sr-only">
        {status === 'copied'
          ? `${label} copiado.`
          : status === 'manual'
            ? 'Não foi possível copiar sozinho: o texto está selecionado, use Ctrl+C.'
            : ''}
      </p>
    </div>
  );
}
