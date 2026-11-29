import { Check, ChevronDown } from 'lucide-react';
import { Select as SelectPrimitive } from 'radix-ui';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { FieldError } from './text-field';

export const SelectRoot = SelectPrimitive.Root;
export const SelectValue = SelectPrimitive.Value;
export const SelectGroup = SelectPrimitive.Group;

export function SelectTrigger({
  className,
  children,
  size = 'md',
  icon,
  ...props
}: ComponentProps<typeof SelectPrimitive.Trigger> & { size?: 'md' | 'lg'; icon?: ReactNode }) {
  return (
    <SelectPrimitive.Trigger
      className={cn(
        'focus-ring transition-fast inline-flex w-full items-center justify-between gap-2 rounded-control border border-border-input',
        'bg-surface px-3 text-left text-body-sm font-medium text-text hover:bg-interaction-hover dark:bg-surface-raised dark:in-data-[slot=overlay]:bg-transparent',
        'disabled:cursor-not-allowed disabled:opacity-50 data-[placeholder]:text-text-subtle',
        '[&_svg]:size-4 [&_svg]:shrink-0',
        size === 'md' ? 'h-(--size-control-md)' : 'h-(--size-control-lg)',
        className,
      )}
      {...props}
    >
      <span className="flex min-w-0 items-center gap-2 truncate">
        {icon ? <span aria-hidden="true">{icon}</span> : null}
        {children}
      </span>
      <SelectPrimitive.Icon asChild>
        <ChevronDown aria-hidden="true" className="text-text-subtle" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

export function SelectContent({
  className,
  children,
  position = 'popper',
  ...props
}: ComponentProps<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        position={position}
        sideOffset={4}
        className={cn(
          'z-50 max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width) overflow-hidden',
          'rounded-overlay border border-border bg-surface-overlay text-text shadow-overlay',
          'origin-(--radix-select-content-transform-origin) data-[state=open]:animate-popover-in data-[state=closed]:animate-popover-out',
          className,
        )}
        {...props}
      >
        <SelectPrimitive.Viewport className="p-1">{children}</SelectPrimitive.Viewport>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

export function SelectItem({
  className,
  children,
  ...props
}: ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      className={cn(
        'relative flex h-(--size-control-md) cursor-pointer items-center rounded-control pr-8 pl-2 text-body-sm outline-none select-none',
        'data-[highlighted]:bg-interaction-hover data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
        className,
      )}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className="absolute right-2 inline-flex items-center text-accent">
        <Check aria-hidden="true" className="size-4" />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}

export function SelectLabel({ className, ...props }: ComponentProps<typeof SelectPrimitive.Label>) {
  return (
    <SelectPrimitive.Label
      className={cn('px-2 pt-2 pb-1 text-overline text-text-subtle uppercase', className)}
      {...props}
    />
  );
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

/** Grupo com título (ex.: "Próximos meses"); o leitor de tela anuncia o grupo junto da opção. */
export interface SelectOptionGroup {
  group: string;
  /** Complemento do título, mais discreto ("com parcelas lançadas"). */
  hint?: string;
  options: readonly SelectOption[];
}

/** Fio entre opções (ex.: "Sem banco" separado dos bancos, no fim do filtro). */
export interface SelectSeparatorOption {
  separator: string;
}

type AnyOption = SelectOption | SelectOptionGroup | SelectSeparatorOption;

const isGroup = (o: AnyOption): o is SelectOptionGroup => 'group' in o;
const isSeparator = (o: AnyOption): o is SelectSeparatorOption => 'separator' in o;

function renderOption(o: SelectOption) {
  return (
    <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
      {o.label}
    </SelectItem>
  );
}

export interface SelectProps {
  /** Rótulo do campo (visível por padrão; `labelHidden` o deixa só para leitor de tela). */
  label: string;
  labelHidden?: boolean;
  /** Opções soltas, grupos com título (grupos vazios não aparecem) e fios separadores. */
  options: readonly AnyOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  size?: 'md' | 'lg';
  icon?: ReactNode;
  className?: string;
  /** Mensagem de erro (associada por `aria-describedby`). */
  error?: string;
}

/** Select pronto com rótulo. Radix já oferece busca por digitação (typeahead). */
export function Select({
  label,
  labelHidden = false,
  options,
  value,
  defaultValue,
  onValueChange,
  placeholder,
  disabled,
  size,
  icon,
  className,
  error,
}: SelectProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label htmlFor={id} className={cn('text-label text-text-subtle', labelHidden && 'sr-only')}>
        {label}
      </label>
      <SelectRoot
        value={value}
        defaultValue={defaultValue}
        onValueChange={onValueChange}
        disabled={disabled}
      >
        <SelectTrigger
          id={id}
          size={size}
          icon={icon}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={cn(error && 'border-negative')}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) =>
            isSeparator(o) ? (
              <SelectPrimitive.Separator
                key={`fio-${o.separator}`}
                className="-mx-1 my-1 h-(--size-hairline-width) bg-border"
              />
            ) : isGroup(o) ? (
              o.options.length > 0 ? (
                <SelectGroup key={`grupo-${o.group}`}>
                  <SelectLabel>
                    {o.group}
                    {o.hint ? (
                      <span className="ml-1.5 font-normal tracking-normal normal-case">
                        {o.hint}
                      </span>
                    ) : null}
                  </SelectLabel>
                  {o.options.map(renderOption)}
                </SelectGroup>
              ) : null
            ) : (
              renderOption(o)
            ),
          )}
        </SelectContent>
      </SelectRoot>
      {/* Mesmo erro (com ícone) dos outros campos (auditoria B13). */}
      {error ? <FieldError id={errorId}>{error}</FieldError> : null}
    </div>
  );
}
