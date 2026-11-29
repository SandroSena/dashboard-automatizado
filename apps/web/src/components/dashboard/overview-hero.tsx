import { useId, type ReactNode } from 'react';
import { heroFontSize, MoneyFigure } from '@/components/ui/money-figure';
import { Skeleton, LoadingStatus } from '@/components/ui/skeleton';
import { formatGreeting } from '@/lib/greeting';
import { enter } from '@/lib/motion';

/** Número principal do topo (o saldo do mês, no painel pessoal). */
export interface HeroFigure {
  /** "Sobram até agora", "Sobraram em outubro", "Já lançado em março". */
  label: string;
  cents: number;
  /** Saldo negativo: parte inteira em `negative` (sempre com o "−"). */
  negative: boolean;
}

export interface OverviewHeroProps {
  /** `display_name` de quem está logado ("Boa tarde, <nome>"). */
  displayName: string;
  now: Date;
  /** Título no lugar da saudação (ex.: "Espaço do casal"). */
  heading?: ReactNode;
  /** "Novembro de 2026 · Pessoal" (exibido em caixa alta). */
  overline: string;
  /** À direita do sobretítulo: Editar painel, seletor de mês, "Com a minha parte do casal". */
  controls: ReactNode;
  /** Só no celular, antes dos controles (abas Pessoal/Casal). */
  mobileBetween?: ReactNode;
  /** Saldo do mês (da API); `undefined` enquanto carrega. */
  figure: HeroFigure | undefined;
  /**
   * Rótulo + número montados por quem usa (ex.: o acerto do casal, com avatar): substitui
   * `figure` (e o seu skeleton).
   */
  figureSlot?: ReactNode;
  /** O número troca com o mês (`data-swap`)? O acerto do casal não muda com o mês. */
  figureSwaps?: boolean;
  /** Ações abaixo da frase (ex.: "Registrar acerto", "Despesa do casal"). */
  actions?: ReactNode;
  /** Frase de apoio ("Entrou … e saiu …"); `undefined` enquanto carrega. */
  lede: ReactNode;
  /** Medidor do mês (ou o aviso de mês futuro). */
  aside: ReactNode;
  /** A saudação entra junto (1º carregamento já com dados); senão ela já estava na tela. */
  animateGreeting: boolean;
}

/**
 * Topo do painel (redesenho premium, Fase 2 — protótipo `heroHTML`): sobretítulo e controles,
 * saudação em Fraunces, o **saldo como número principal** (grande e fluido — `text-hero`,
 * relativo à largura do topo; "R$" e centavos menores em `text-subtle`), a frase de apoio e, à
 * direita, o medidor do mês. Os blocos com dados levam `data-swap` (troca de mês) e cada
 * contêiner tem a sua entrada (`data-enter`, 1º carregamento da sessão).
 */
export function OverviewHero({
  displayName,
  now,
  overline,
  controls,
  mobileBetween,
  heading,
  figure,
  figureSlot,
  figureSwaps = true,
  actions,
  lede,
  aside,
  animateGreeting,
}: OverviewHeroProps) {
  const greetingId = useId();
  // Uma grade só: no celular a ordem do DOM (sobretítulo → saudação → abas → controles →
  // número → medidor, como na v2); no computador cada peça vai para o seu lugar — sobretítulo e
  // controles na 1ª linha, saudação e número à esquerda, medidor à direita, alinhado embaixo.
  return (
    <section
      aria-labelledby={greetingId}
      className="@container grid grid-cols-1 gap-x-12 desktop:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"
    >
      <p
        className="text-overline text-text-subtle uppercase desktop:col-start-1 desktop:row-start-1 desktop:self-center desktop:justify-self-start"
        {...enter('fade', 0)}
      >
        {overline}
      </p>
      <h1
        id={greetingId}
        className="mt-1.5 font-display text-display text-balance text-text opsz-display desktop:col-start-1 desktop:row-start-2 desktop:mt-4"
        {...(animateGreeting ? enter('rise', 0) : {})}
      >
        {heading ?? formatGreeting(displayName, now)}
      </h1>
      {mobileBetween ? <div className="mt-4 desktop:hidden">{mobileBetween}</div> : null}
      <div
        // Computador: a linha de cima inteira (sobre as duas colunas), encostada à direita.
        className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 desktop:col-span-2 desktop:col-start-1 desktop:row-start-1 desktop:mt-0 desktop:min-h-(--size-control-md) desktop:flex-nowrap desktop:justify-self-end"
        {...enter('fade', 0)}
      >
        {controls}
      </div>

      <div
        data-swap={figureSwaps ? '' : undefined}
        // `@container`: o número grande (e o `--text-hero`, em `cqi`) mede a própria coluna.
        className="@container mt-6 min-w-0 desktop:col-start-1 desktop:row-start-3 desktop:mt-5"
      >
        {figureSlot ??
          (figure ? (
            <>
              <p className="mb-1.5 text-body text-text-subtle" {...enter('fade', 60)}>
                {figure.label}
              </p>
              {/* O leitor de tela ouve o valor completo ("R$ 3.566,53"), não as partes. */}
              <p
                data-testid="hero-figure"
                className="mb-5 text-hero text-text"
                {...enter('figure', 60)}
                // Valor de milhão não corta no 360: encolhe até caber na coluna.
                style={{ ...enter('figure', 60).style, fontSize: heroFontSize(figure.cents) }}
              >
                <MoneyFigure cents={figure.cents} variant="hero" negativeTone={figure.negative} />
              </p>
            </>
          ) : (
            <LoadingStatus label="Carregando o saldo do mês…" className="mb-5 flex flex-col gap-3">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-16 w-full max-w-md" />
            </LoadingStatus>
          ))}
        {/* `div`: a frase pode ser um skeleton enquanto carrega. */}
        <div
          className="max-w-prose text-lead text-pretty text-text tabular-nums"
          {...enter('rise', 130, 6)}
        >
          {lede ?? (
            <LoadingStatus
              as="span"
              label="Carregando o resumo…"
              className="inline-block w-full max-w-md"
            >
              <Skeleton className="h-5 w-full" />
            </LoadingStatus>
          )}
        </div>
        {actions ? (
          <div className="mt-6 flex flex-wrap gap-2" {...enter('rise', 170, 6)}>
            {actions}
          </div>
        ) : null}
      </div>
      <div
        data-swap=""
        className="mt-8 min-w-0 desktop:col-start-2 desktop:row-span-2 desktop:row-start-2 desktop:mt-0 desktop:self-end desktop:pb-1"
        {...enter('rise', 150, 6)}
      >
        {aside}
      </div>
    </section>
  );
}
