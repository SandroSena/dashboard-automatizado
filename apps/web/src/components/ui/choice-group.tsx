import { useId, type ReactNode, type Ref } from 'react';
import { FieldError } from '@/components/ui/text-field';
import { cn } from '@/lib/utils';

export interface ChoiceOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Texto de apoio (só na variante `cards`). */
  hint?: ReactNode;
  disabled?: boolean;
}

export interface ChoiceGroupProps<T extends string> {
  /** Rótulo do grupo (vira `<legend>`). */
  legend: string;
  legendHidden?: boolean;
  name?: string;
  options: readonly ChoiceOption<T>[];
  /** Opção marcada; `''` = nenhuma (ex.: Banco, que começa sem escolha). */
  value: T | '';
  onValueChange: (value: T) => void;
  /** `segmented`: botões lado a lado (Despesa | Receita) · `cards`: opções com texto de apoio. */
  variant?: 'segmented' | 'cards';
  /**
   * Só no `segmented`: `grid-2-4` = grade 2 × 2 no celular e 4 colunas do tablet em diante (o
   * Banco: quatro nomes não cabem lado a lado em 328px). Mesmo visual do segmentado.
   * Só no `cards`: `grid-3` = empilhado no celular e 3 colunas do tablet em diante (o escopo
   * da edição de parcelas: só esta / esta e as próximas / todas).
   */
  layout?: 'row' | 'grid-2-4' | 'grid-3';
  /**
   * Ref do rádio que recebe o foco quando o grupo tem erro (o marcado ou, sem nenhum, o 1º
   * habilitado) — passe o `field.ref` do React Hook Form para o foco ir ao grupo.
   */
  inputRef?: Ref<HTMLInputElement>;
  /** Dica abaixo do grupo (associada por `aria-describedby`). */
  hint?: ReactNode;
  /**
   * A dica muda conforme o resto do formulário (ex.: opções que ficam indisponíveis) — anuncia
   * a troca ao leitor de tela (`aria-live="polite"`).
   */
  hintLive?: boolean;
  error?: string;
  className?: string;
}

/**
 * Grupo de rádios nativos (setas trocam, Tab entra/sai do grupo). O contorno usa `border-input`
 * (≥ 3:1) e o selecionado `accent` — nunca só cor: o segmento ativo muda preenchimento e texto.
 */
export function ChoiceGroup<T extends string>({
  legend,
  legendHidden = false,
  name,
  options,
  value,
  onValueChange,
  variant = 'segmented',
  layout = 'row',
  inputRef,
  hint,
  hintLive = false,
  error,
  className,
}: ChoiceGroupProps<T>) {
  const id = useId();
  const groupName = name ?? id;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');
  const focusTarget =
    options.find((o) => o.value === value && !o.disabled)?.value ??
    options.find((o) => !o.disabled)?.value;

  return (
    <fieldset
      className={cn('flex min-w-0 flex-col gap-1.5', className)}
      aria-describedby={describedBy || undefined}
      aria-invalid={error ? true : undefined}
    >
      <legend className={cn('mb-1.5 text-label text-text', legendHidden && 'sr-only')}>
        {legend}
      </legend>
      <div
        className={cn(
          variant === 'segmented'
            ? cn(
                'w-full gap-0.5 rounded-control border border-border-input p-0.5',
                layout === 'grid-2-4' ? 'grid grid-cols-2 tablet:grid-cols-4' : 'inline-flex',
                // Erro: contorno de 2px (borda + anel de 1px por fora, sem deslocar o layout).
                error && 'border-negative ring-1 ring-negative',
              )
            : cn(
                'grid gap-2',
                layout === 'grid-3' ? 'tablet:grid-cols-3' : 'tablet:grid-cols-2',
                // Erro: borda negativa nos cartões (o marcado mantém o destaque), como no `segmented`.
                error && '[&>label]:border-negative',
              ),
        )}
      >
        {options.map((o) => (
          <label
            key={o.value}
            className={cn(
              'group/choice transition-fast relative flex cursor-pointer items-center gap-2',
              'has-focus-visible:outline-(length:--size-focus-ring-width) has-focus-visible:outline-offset-(--size-focus-ring-offset) has-focus-visible:outline-focus has-focus-visible:outline-solid',
              'has-disabled:cursor-not-allowed has-disabled:opacity-50',
              variant === 'segmented'
                ? 'press h-(--size-control-md) min-w-0 flex-1 justify-center rounded-sm px-3 text-body-sm font-medium text-text hover:bg-interaction-hover has-checked:bg-accent has-checked:text-accent-contrast'
                : 'min-h-10 rounded-control border border-border px-3 py-2 hover:bg-interaction-hover has-checked:border-accent has-checked:bg-accent-subtle',
            )}
          >
            <input
              ref={o.value === focusTarget ? inputRef : undefined}
              type="radio"
              name={groupName}
              value={o.value}
              checked={value === o.value}
              disabled={o.disabled}
              onChange={() => {
                onValueChange(o.value);
              }}
              className={
                variant === 'segmented'
                  ? 'sr-only'
                  : 'size-4 shrink-0 cursor-pointer appearance-none rounded-full border border-border-input bg-surface outline-none checked:border-5 checked:border-accent dark:bg-surface-raised'
              }
            />
            {variant === 'segmented' ? (
              <span className="truncate">{o.label}</span>
            ) : (
              <span className="flex min-w-0 flex-col">
                <span className="text-body font-medium text-text">{o.label}</span>
                {/* Marcado (fundo `accent-subtle`): a dica sobe para `text`; o `text-subtle` dava
                    3,48:1 no escuro (auditoria A2) e AA pede 4,5:1. */}
                {o.hint ? (
                  <span className="text-body-sm text-text-subtle group-has-checked/choice:text-text">
                    {o.hint}
                  </span>
                ) : null}
              </span>
            )}
          </label>
        ))}
      </div>
      {hint ? (
        <p
          id={hintId}
          className="text-body-sm text-text-subtle"
          aria-live={hintLive ? 'polite' : undefined}
        >
          {hint}
        </p>
      ) : null}
      {error ? <FieldError id={errorId}>{error}</FieldError> : null}
    </fieldset>
  );
}
