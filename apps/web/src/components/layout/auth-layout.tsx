import type { ReactNode } from 'react';

export interface AuthLayoutProps {
  /** Título da aba do navegador. */
  documentTitle: string;
  overline: string;
  title: string;
  lead?: ReactNode;
  children: ReactNode;
  /** Abaixo do formulário: link para a outra tela (entrar ↔ criar conta). */
  footer?: ReactNode;
}

/**
 * Página de autenticação editorial (Tinta & Papel): marca em Fraunces itálico, sobretítulo,
 * título grande e o formulário direto no papel — sem cartão. No desktop, a frase da marca
 * ocupa a coluna da esquerda e o formulário a da direita, separados por um fio.
 */
export function AuthLayout({
  documentTitle,
  overline,
  title,
  lead,
  children,
  footer,
}: AuthLayoutProps) {
  return (
    <div className="min-h-dvh bg-bg text-text">
      <title>{documentTitle}</title>
      <div className="mx-auto grid min-h-dvh max-w-(--layout-max-width) grid-rows-[auto_1fr] px-(--layout-gutter) desktop:grid-cols-2 desktop:grid-rows-1 desktop:gap-16">
        <header className="flex flex-col justify-between gap-6 py-6 desktop:py-16">
          <p className="font-display text-section font-semibold text-text italic opsz-section">
            Finanças
          </p>
          <p className="hidden max-w-md font-display text-display text-text italic opsz-display desktop:block">
            Seu dinheiro e o do casal, contados com calma.
          </p>
          <p className="hidden text-body-sm text-text-subtle desktop:block">
            Lance pelo Claude, acompanhe por aqui.
          </p>
        </header>
        <main
          id="conteudo"
          className="flex flex-col pb-10 desktop:justify-center desktop:border-l desktop:border-border desktop:py-16 desktop:pl-16"
        >
          <div className="flex w-full max-w-md flex-col gap-6">
            <div className="rule-t pt-4">
              <p className="text-overline text-text-subtle uppercase">{overline}</p>
              <h1 className="mt-1 font-display text-title text-text opsz-display">{title}</h1>
              {lead ? <div className="mt-2 text-body text-text-subtle">{lead}</div> : null}
            </div>
            {children}
            {footer ? <div className="hairline-t pt-4 text-body text-text">{footer}</div> : null}
          </div>
        </main>
      </div>
    </div>
  );
}
