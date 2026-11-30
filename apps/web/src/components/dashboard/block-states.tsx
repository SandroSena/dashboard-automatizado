import { RotateCw } from 'lucide-react';
import { use, useId, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { SectionBadgeContext } from '@/components/ui/section-header';

/** Erro de um bloco do painel: frase + "Tentar de novo" (pessoal e casal). */
export function BlockError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 py-6">
      <p className="text-body text-text">{message}</p>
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

/**
 * Bloco vazio compacto (Fase 7, opção A): título, uma frase e um botão numa linha só — para
 * Orçamentos e Próximas parcelas quando não há nada, sem ocupar um bloco inteiro.
 */
export function CompactEmpty({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action: ReactNode;
}) {
  const titleId = useId();
  // Mesmo selo do cabeçalho completo ("Novo"): o bloco pode estar vazio justo quando é novo.
  const badge = use(SectionBadgeContext);
  return (
    <section
      aria-labelledby={titleId}
      data-compact=""
      className="flex items-center justify-between gap-3 rule-t pt-3 pb-1"
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 id={titleId} className="font-display text-body font-semibold text-text opsz-section">
            {title}
          </h2>
          {badge}
        </div>
        <p className="text-body-sm text-text-subtle">{text}</p>
      </div>
      <div className="shrink-0">{action}</div>
    </section>
  );
}
