import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface EmptyStateProps extends Omit<ComponentProps<'div'>, 'title'> {
  /** Título curto, convidativo: "Nenhum gasto ainda". */
  title: string;
  description?: ReactNode;
  /** Ação primária, ex.: `<Button>Lance seu primeiro gasto</Button>`. */
  action?: ReactNode;
  /** Ícone lucide opcional (24px, `text-subtle`). */
  icon?: ReactNode;
  /** Nível do título (padrão h3, dentro de um bloco com h2). */
  headingLevel?: 'h2' | 'h3' | 'h4';
}

export function EmptyState({
  title,
  description,
  action,
  icon,
  headingLevel: Heading = 'h3',
  className,
  ...props
}: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-start gap-2 py-6 text-left', className)} {...props}>
      {icon ? (
        <span aria-hidden="true" className="text-text-subtle [&_svg]:size-6">
          {icon}
        </span>
      ) : null}
      <Heading className="font-display text-section opsz-section text-text">{title}</Heading>
      {description ? <p className="max-w-prose text-body text-text-subtle">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
