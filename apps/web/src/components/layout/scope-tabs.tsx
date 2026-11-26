import { Users } from 'lucide-react';
import { Tabs as TabsPrimitive } from 'radix-ui';
import { useId, useRef } from 'react';
import { Tooltip } from '@/components/ui/tooltip';
import { useSlidingIndicator } from '@/hooks/use-sliding-indicator';
import { cn } from '@/lib/utils';

export type Scope = 'personal' | 'couple';

export interface ScopeTabsProps {
  /**
   * Escopo atual; `null` = estado neutro (nenhuma aba marcada, indicador escondido) — ex.:
   * Lançamentos com o contexto "Pessoal e casal", que não é nenhum dos dois.
   */
  value: Scope | null;
  onValueChange: (scope: Scope) => void;
  /**
   * `underline`: texto com sublinhado de 2px em `accent` que desliza entre as abas (cabeçalho
   * desktop; 240ms `in-out`, sem animar ao carregar — Fase 3 premium).
   * `segmented`: largura total, ativo em `accent`/`accent-contrast` (mobile).
   */
  variant?: 'underline' | 'segmented';
  /** id da região cujo conteúdo muda com o escopo (vira `aria-controls`). */
  controls?: string;
  className?: string;
  /** Rótulos visíveis (pt-BR). */
  labels?: { personal: string; couple: string };
  /**
   * Motivo de "Casal" estar indisponível (ex.: o usuário ainda não tem casal). A aba continua
   * focável (para a dica ser alcançável pelo teclado), com `aria-disabled` e a dica em tooltip
   * + `aria-describedby`; selecioná-la não troca o escopo.
   */
  coupleDisabledReason?: string;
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
  coupleDisabledReason,
}: ScopeTabsProps) {
  const segmented = variant === 'segmented';
  const hintId = useId();
  const coupleDisabled = coupleDisabledReason !== undefined;
  const listRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useSlidingIndicator(
    listRef,
    segmented ? '[data-none]' : '[data-state="active"]',
    `${variant}:${value ?? 'neutro'}`,
  );
  const trigger = cn(
    'focus-ring transition-fast press inline-flex cursor-pointer items-center justify-center gap-1.5 font-sans whitespace-nowrap',
    segmented
      ? [
          'h-(--size-control-lg) flex-1 rounded-control text-body font-semibold text-text',
          'hover:bg-interaction-hover data-[state=active]:bg-accent data-[state=active]:text-accent-contrast',
        ]
      : [
          'h-(--size-control-md) px-0.5 text-body font-medium text-text-subtle',
          'hover:text-text data-[state=active]:font-semibold data-[state=active]:text-text',
        ],
  );
  return (
    <TabsPrimitive.Root
      value={value ?? ''}
      onValueChange={(v) => {
        if (!isScope(v) || (v === 'couple' && coupleDisabled)) return;
        onValueChange(v);
      }}
      activationMode="automatic"
      className={className}
    >
      <TabsPrimitive.List
        ref={listRef}
        aria-label="Escopo"
        className={cn(
          'relative flex items-center',
          segmented
            ? 'w-full gap-1 rounded-control border border-border-input bg-surface p-1 dark:bg-surface-raised'
            : 'gap-4',
        )}
      >
        <TabsPrimitive.Trigger value="personal" aria-controls={controls} className={trigger}>
          {labels.personal}
        </TabsPrimitive.Trigger>
        {coupleDisabled ? (
          <Tooltip content={coupleDisabledReason}>
            <TabsPrimitive.Trigger
              value="couple"
              aria-disabled="true"
              aria-describedby={hintId}
              className={cn(
                trigger,
                'cursor-not-allowed opacity-50 hover:bg-transparent hover:text-text-subtle',
                segmented && 'hover:text-text',
              )}
            >
              {segmented ? <Users aria-hidden="true" className="size-4" /> : null}
              {labels.couple}
            </TabsPrimitive.Trigger>
          </Tooltip>
        ) : (
          <TabsPrimitive.Trigger value="couple" aria-controls={controls} className={trigger}>
            {segmented ? <Users aria-hidden="true" className="size-4" /> : null}
            {labels.couple}
          </TabsPrimitive.Trigger>
        )}
        {segmented ? null : (
          <span
            ref={indicatorRef}
            aria-hidden="true"
            data-slide-indicator=""
            className="pointer-events-none absolute bottom-0 left-0 h-(--size-rule-width) bg-accent opacity-0"
          />
        )}
      </TabsPrimitive.List>
      {coupleDisabled ? (
        <span id={hintId} className="sr-only">
          {coupleDisabledReason}
        </span>
      ) : null}
    </TabsPrimitive.Root>
  );
}
