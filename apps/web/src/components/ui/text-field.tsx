import { CircleAlert, Eye, EyeOff } from 'lucide-react';
import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface TextFieldProps extends Omit<ComponentProps<'input'>, 'size'> {
  /** Rótulo visível (sempre presente — WCAG 3.3.2). */
  label: string;
  /** Dica permanente abaixo do campo (associada por `aria-describedby`). */
  hint?: ReactNode;
  /** Mensagem de erro (associada por `aria-describedby`, com ícone — não só cor). */
  error?: string;
  /** Elemento à direita, dentro do campo (ex.: botão "mostrar senha"). */
  trailing?: ReactNode;
  /** Prefixo decorativo à esquerda, dentro do campo (ex.: "R$"). */
  leading?: ReactNode;
  className?: string;
  inputClassName?: string;
}

export const inputClass = cn(
  'focus-ring transition-fast h-(--size-control-lg) w-full min-w-0 rounded-control border border-border-input bg-surface px-3',
  'text-body text-text placeholder:text-text-subtle dark:bg-surface-raised',
  'hover:border-text-subtle disabled:cursor-not-allowed disabled:opacity-50',
  // Dentro de diálogo/folha no escuro: fundo do próprio overlay (só o contorno marca o campo).
  'dark:in-data-[slot=overlay]:bg-transparent',
  'aria-invalid:border-negative',
);

/** Mensagem de erro de campo: ícone + texto em `negative`. */
export function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="flex items-start gap-1.5 text-body-sm text-negative">
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** Campo de texto com rótulo, dica e erro. Aceita `ref` (React Hook Form `register`). */
export function TextField({
  label,
  hint,
  error,
  trailing,
  leading,
  className,
  inputClassName,
  id: idProp,
  'aria-describedby': describedByProp,
  ...props
}: TextFieldProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy =
    [describedByProp, hint ? hintId : undefined, error ? errorId : undefined]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-label text-text">
        {label}
      </label>
      <div className="relative flex items-center">
        {leading ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3 text-body text-text-subtle"
          >
            {leading}
          </span>
        ) : null}
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            inputClass,
            trailing ? 'pr-11' : undefined,
            leading ? 'pl-10' : undefined,
            inputClassName,
          )}
          {...props}
        />
        {trailing ? (
          <div className="absolute inset-y-0 right-0.5 flex items-center">{trailing}</div>
        ) : null}
      </div>
      {hint ? (
        <div id={hintId} className="text-body-sm text-text-subtle">
          {hint}
        </div>
      ) : null}
      {error ? <FieldError id={errorId}>{error}</FieldError> : null}
    </div>
  );
}

export type PasswordFieldProps = Omit<TextFieldProps, 'type' | 'trailing'>;

/** Campo de senha com "Mostrar senha" (botão alternável, `aria-pressed`). */
export function PasswordField({ id: idProp, ...props }: PasswordFieldProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      {...props}
      id={id}
      type={visible ? 'text' : 'password'}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      trailing={
        <button
          type="button"
          aria-controls={id}
          aria-pressed={visible}
          aria-label="Mostrar senha"
          title={visible ? 'Ocultar senha' : 'Mostrar senha'}
          onClick={() => {
            setVisible((v) => !v);
          }}
          className={cn(
            'focus-ring transition-fast inline-flex size-(--size-control-md) cursor-pointer items-center justify-center rounded-control text-text-subtle',
            'hover:bg-interaction-hover hover:text-text [&_svg]:size-(--size-icon-md)',
          )}
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </button>
      }
    />
  );
}
