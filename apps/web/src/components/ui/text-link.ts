/** Link de texto (corpo): destaque + sublinhado, que some no hover; foco padrão. */
export const textLinkClass =
  'focus-ring transition-fast rounded-sm font-semibold text-accent underline underline-offset-4 hover:no-underline';

/**
 * Área de toque maior sem mudar o visual (auditoria M5): um `::after` invisível 12px acima e
 * abaixo (≈ 44px de altura num texto de 20px) e 6px dos lados — metade do `gap-3` entre ações
 * vizinhas, para as áreas não se sobreporem.
 */
export const hitAreaClass =
  "relative after:absolute after:-inset-x-1.5 after:-inset-y-3 after:content-['']";

/** Ação discreta no cabeçalho de bloco ("ver tabela", "ver todos", "editar"). */
export const blockActionClass = `focus-ring rounded-sm text-body-sm text-text-subtle underline-offset-4 hover:text-text hover:underline ${hitAreaClass}`;

/**
 * Link dentro de uma frase de leitura (topo do painel): cor do texto, sublinhado leve que
 * acende no hover (redesenho premium, Fase 2).
 */
export const inlineLinkClass =
  'focus-ring transition-fast rounded-sm text-text underline decoration-text/30 underline-offset-4 hover:decoration-text';
