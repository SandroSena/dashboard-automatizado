import { createContext, use, useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface SectionHeaderProps extends Omit<ComponentProps<'header'>, 'title'> {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Nível do título (padrão h2). */
  as?: 'h2' | 'h3';
  /** Ações à direita: legenda, "ver tabela", alça de arraste. */
  actions?: ReactNode;
  /** id aplicado ao título (para `aria-labelledby`). */
  titleId?: string;
  /** Desliga a régua de 2px quando o bloco-pai já a desenha. */
  rule?: boolean;
}

/**
 * Selo ao lado do título de um bloco, posto por quem monta o painel (ex.: "Novo" nos blocos que
 * acabaram de entrar — Fase 7) sem que cada bloco precise saber disso. Fica **fora** do título,
 * para não mudar o nome acessível do bloco.
 */
export const SectionBadgeContext = createContext<ReactNode>(null);

/** Abre cada bloco: régua de 2px, título Fraunces e subtítulo curto. */
export function SectionHeader({
  title,
  subtitle,
  as: Heading = 'h2',
  actions,
  titleId,
  rule = true,
  className,
  ...props
}: SectionHeaderProps) {
  const badge = use(SectionBadgeContext);
  return (
    <header
      className={cn('flex items-start justify-between gap-4 pt-3.5', rule && 'rule-t', className)}
      {...props}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Heading id={titleId} className="font-display text-section opsz-section text-text">
            {title}
          </Heading>
          {badge}
        </div>
        {subtitle ? <p className="mt-0.5 text-body-sm text-text-subtle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-3">{actions}</div> : null}
    </header>
  );
}

export interface SectionBlockProps extends Omit<ComponentProps<'section'>, 'title'> {
  title: ReactNode;
  subtitle?: ReactNode;
  as?: 'h2' | 'h3';
  actions?: ReactNode;
  /** Rodapé do bloco: desce até o fim (`margin-top: auto`) e alinha os blocos da mesma linha. */
  footer?: ReactNode;
}

/** Rodapé comum de bloco (frase de apoio): empurrado para baixo, alinhado entre vizinhos. */
export function BlockFooter({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      data-block-footer=""
      className={cn('mt-auto text-body-sm text-text-subtle tabular-nums', className)}
    >
      {children}
    </div>
  );
}

/**
 * Bloco de conteúdo editorial: régua de 2px + SectionHeader + corpo (+ rodapé alinhado). Sem
 * fundo nos dois temas: no escuro a separação também vem da régua e dos fios (redesenho
 * premium, Fase 2 — só os overlays ganham tom).
 */
export function SectionBlock({
  title,
  subtitle,
  as = 'h2',
  actions,
  footer,
  className,
  children,
  ...props
}: SectionBlockProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className={cn('flex min-w-0 flex-col gap-4 rule-t', className)}
      {...props}
    >
      <SectionHeader
        title={title}
        subtitle={subtitle}
        as={as}
        actions={actions}
        titleId={titleId}
        rule={false}
      />
      {children}
      {footer ? <BlockFooter>{footer}</BlockFooter> : null}
    </section>
  );
}
