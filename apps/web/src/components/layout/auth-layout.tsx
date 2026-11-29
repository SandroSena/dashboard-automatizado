import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatEditionDate } from '@/lib/format';
import { enter, useMountEntrance } from '@/lib/motion';

const AUTH_ENTRANCE_KEY = 'financas:entrada-vista';

export interface AuthLayoutProps {
  /** Título da aba do navegador. */
  documentTitle: string;
  overline: string;
  title: string;
  lead?: ReactNode;
  children: ReactNode;
  /** Abaixo do formulário: link para a outra tela (entrar ↔ criar conta). */
  footer?: ReactNode;
  /** Instante da linha de edição (padrão: agora). Fixe para stories/testes. */
  now?: Date;
}

/**
 * Telas de entrada (Entrar, Criar conta, Autorizar, Convite) no layout editorial do redesenho
 * premium (Fase 3 — protótipo `entrarHTML`): à esquerda, a linha de edição (data por extenso,
 * São Paulo), a marca "Finanças" enorme em Fraunces itálica e o slogan; à direita, o formulário
 * direto no papel, sem cartão. No celular, empilha. Como são telas vistas raramente, a marca
 * entra com revelação por `clip-path` e o resto em fade curto — só na 1ª tela de entrada da
 * sessão; depois, só o formulário faz um fade curto (`useMountEntrance`; com menos movimento,
 * só fade).
 */
export function AuthLayout({
  documentTitle,
  overline,
  title,
  lead,
  children,
  footer,
  now,
}: AuthLayoutProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  useMountEntrance(rootRef);
  const [instant] = useState(() => now ?? new Date());
  // A revelação da marca (e a entrada da coluna dela) só na 1ª tela de entrada da sessão: ir e
  // voltar entre Entrar e Criar conta não repete — só o formulário faz um fade curto.
  const [firstView] = useState(() => {
    try {
      return window.sessionStorage.getItem(AUTH_ENTRANCE_KEY) !== '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      window.sessionStorage.setItem(AUTH_ENTRANCE_KEY, '1');
    } catch {
      // Sem sessionStorage: segue sem a revelação.
    }
  }, []);
  const brandEnter = <T,>(props: T) => (firstView ? props : {});
  return (
    <div ref={rootRef} className="@container min-h-dvh bg-bg text-text">
      <title>{documentTitle}</title>
      <div className="mx-auto grid min-h-dvh max-w-(--layout-max-width) grid-cols-1 desktop:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <header className="flex min-w-0 flex-col justify-between gap-6 px-(--layout-gutter) pt-[calc(--spacing(7)+env(safe-area-inset-top,0px))] pb-2 desktop:border-r desktop:border-border desktop:px-16 desktop:py-12">
          <div className="min-w-0">
            <p
              className="flex flex-wrap justify-between gap-x-4 rule-t hairline-b py-2 text-label text-text-subtle"
              {...brandEnter(enter('fade', 0))}
            >
              <span>{formatEditionDate(instant)}</span>
              <span>São Paulo</span>
            </p>
            <p className="mt-6 font-display text-masthead text-text italic opsz-display desktop:mt-7">
              <span className="inline-block" {...brandEnter(enter('reveal', 60))}>
                Finanças
              </span>
            </p>
            <p
              className="mt-5 max-w-sm font-display text-lead text-text-subtle italic desktop:mt-7 desktop:text-section desktop:font-normal"
              {...brandEnter(enter('rise', 260))}
            >
              O mês contado como uma boa página de jornal: o seu e o do casal.
            </p>
          </div>
          <p
            className="hidden text-overline text-text-subtle uppercase desktop:block"
            {...brandEnter(enter('fade', 400))}
          >
            Pessoal · Casal · Claude
          </p>
        </header>
        <main
          id="conteudo"
          className="flex min-w-0 flex-col px-(--layout-gutter) pt-6 pb-10 desktop:justify-center desktop:px-16 desktop:py-12"
          {...(firstView ? enter('rise', 200) : enter('fade', 0))}
        >
          <div className="flex w-full max-w-md flex-col gap-6">
            <div>
              <p className="text-overline text-text-subtle uppercase">{overline}</p>
              <h1 className="mt-1.5 font-display text-title text-text opsz-display">{title}</h1>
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
