import { Users } from 'lucide-react';
import { Tabs as TabsPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

export type Scope = 'personal' | 'couple';

export interface ScopeTabsProps {
  value: Scope;
  onValueChange: (scope: Scope) => void;
  /**
   * `underline`: texto com sublinhado de 2px em `accent` (cabeçalho desktop).
   * `segmented`: largura total, ativo em `accent`/`accent-contrast` (mobile).
   */
  variant?: 'underline' | 'segmented';
  /** id da região cujo conteúdo muda com o escopo (vira `aria-controls`). */
  controls?: string;
  className?: string;
  /** Rótulos visíveis (pt-BR). */
  labels?: { personal: string; couple: string };
}

const isScope = (v: string): v is Scope => v === 'personal' || v === 'couple';

/** Abas Pessoal | Casal. Setas trocam o escopo (ativação automática do Radix Tabs). */
export function ScopeTabs({
  value,
  onValueChange,
  variant = 'underline',
  controls,
  className,
  labels = { personal: 'Pessoal', couple: 'Casal' },
}: ScopeTabsProps) {
  const segmented = variant === 'segmented';
  const trigger = cn(
    'focus-ring transition-fast inline-flex cursor-pointer items-center justify-center gap-1.5 font-sans whitespace-nowrap',
    segmented
      ? [
          'h-(--size-control-lg) flex-1 rounded-control text-body font-semibold text-text',
          'hover:bg-interaction-hover data-[state=active]:bg-accent data-[state=active]:text-accent-contrast',
        ]
      : [
          'h-(--size-control-md) border-b-(length:--size-rule-width) border-transparent px-0.5 text-body font-medium text-text-subtle',
          'hover:text-text data-[state=active]:border-accent data-[state=active]:font-semibold data-[state=active]:text-text',
        ],
  );
  return (
    <TabsPrimitive.Root
      value={value}
      onValueChange={(v) => {
        if (isScope(v)) onValueChange(v);
      }}
      activationMode="automatic"
      className={className}
    >
      <TabsPrimitive.List
        aria-label="Escopo"
        className={cn(
          'flex items-center',
          segmented
            ? 'w-full gap-1 rounded-control border border-border bg-surface p-1 dark:bg-surface-raised'
            : 'gap-4',
        )}
      >
        <TabsPrimitive.Trigger value="personal" aria-controls={controls} className={trigger}>
          {labels.personal}
        </TabsPrimitive.Trigger>
        <TabsPrimitive.Trigger value="couple" aria-controls={controls} className={trigger}>
          {segmented ? <Users aria-hidden="true" className="size-4" /> : null}
          {labels.couple}
        </TabsPrimitive.Trigger>
      </TabsPrimitive.List>
    </TabsPrimitive.Root>
  );
}
