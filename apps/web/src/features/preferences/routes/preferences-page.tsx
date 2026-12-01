import { accentPresets } from '@repo/tokens';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { LayoutDashboard, Plug } from 'lucide-react';
import { useTheme } from '@/app/providers/theme-provider';
import { accentSwatchClass } from '@/components/layout/account-menu';
import { PageTitle } from '@/components/layout/page-title';
import { SectionBlock } from '@/components/ui/section-header';
import { buttonVariants } from '@/components/ui/button';
import { textLinkClass } from '@/components/ui/text-link';
import { hasHousehold, meQueryOptions, partnerNameOf } from '@/lib/session';
import { AvatarField } from '../components/avatar-field';
import { DeleteAccount } from '../components/delete-account';
import { DisplayNameForm } from '../components/display-name-form';
import { StartingBalanceForm } from '../components/starting-balance-form';
import { STARTING_POINT_ANCHOR } from '@/lib/api/balance-status';
import { cn } from '@/lib/utils';
import { themePreferences, type ThemePreference } from '@/stores/ui-store';

const THEME_LABEL: Record<ThemePreference, { label: string; hint: string }> = {
  light: { label: 'Claro', hint: 'Tinta sobre papel' },
  dark: { label: 'Escuro', hint: 'Papel sobre tinta' },
  system: { label: 'Automático', hint: 'Segue o sistema' },
};

const optionClass = cn(
  'group/choice transition-fast flex min-h-10 cursor-pointer items-center gap-3 rounded-control border border-border px-3 py-2',
  'hover:bg-interaction-hover has-checked:border-accent has-checked:bg-accent-subtle',
  'has-focus-visible:outline-(length:--size-focus-ring-width) has-focus-visible:outline-offset-(--size-focus-ring-offset) has-focus-visible:outline-focus has-focus-visible:outline-solid',
);

/** Preferências: tema e cor de destaque (store de UI, persistido neste navegador). */
export function PreferencesPage() {
  const { data: me } = useSuspenseQuery(meQueryOptions);
  const { theme, setTheme, accent, setAccent } = useTheme();

  return (
    <>
      <title>Preferências · Finanças</title>
      <PageTitle
        overline={`Sua conta · ${me.displayName}`}
        title="Preferências"
        lead="Tema e cor de destaque ficam salvos neste navegador; o nome e a foto valem em qualquer lugar onde você entrar."
      />

      <div className="grid max-w-3xl gap-8 desktop:gap-10">
        <SectionBlock title="Aparência">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-label text-text">Tema</legend>
            <div className="grid gap-2 tablet:grid-cols-3">
              {themePreferences.map((value) => (
                <label key={value} className={optionClass}>
                  <input
                    type="radio"
                    name="tema"
                    value={value}
                    checked={theme === value}
                    onChange={() => {
                      setTheme(value);
                    }}
                    className="size-4 shrink-0 cursor-pointer appearance-none rounded-full border border-border-input bg-surface outline-none checked:border-5 checked:border-accent dark:bg-surface-raised"
                  />
                  <span className="text-body font-medium text-text">
                    {THEME_LABEL[value].label}
                  </span>
                  <span className="ml-auto text-body-sm text-text-subtle group-has-checked/choice:text-text">
                    {THEME_LABEL[value].hint}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-label text-text">Cor de destaque</legend>
            <div className="grid grid-cols-2 gap-2 tablet:grid-cols-3">
              {accentPresets.map((p) => (
                <label key={p.id} className={optionClass}>
                  <input
                    type="radio"
                    name="destaque"
                    value={p.id}
                    checked={accent === p.id}
                    onChange={() => {
                      setAccent(p.id);
                    }}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={cn('block size-5 shrink-0 rounded-full', accentSwatchClass[p.id])}
                  />
                  <span className="text-body text-text">{p.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </SectionBlock>

        <SectionBlock title="Conta" subtitle="Como você aparece no app">
          <AvatarField me={me} />
          <DisplayNameForm me={me} />
          <dl>
            <dt className="text-label text-text-subtle">E-mail</dt>
            <dd className="mt-1 text-body break-all text-text">{me.email}</dd>
          </dl>
        </SectionBlock>

        <SectionBlock title="Painel" subtitle="Ordem, largura e blocos que aparecem">
          <p className="max-w-prose text-body text-text-subtle">
            Arrume a visão geral do seu jeito. Cada pessoa guarda o seu painel (pessoal e do casal).
          </p>
          <Link
            to="/"
            search={{ editar: true }}
            className={buttonVariants({ variant: 'secondary', className: 'self-start' })}
          >
            <LayoutDashboard aria-hidden="true" />
            Editar painel
          </Link>
        </SectionBlock>

        <SectionBlock
          id={STARTING_POINT_ANCHOR}
          title="Ponto de partida do saldo"
          subtitle="Opcional. Quanto você tinha (ou devia) numa data, para o Status financeiro começar do valor certo."
          className="scroll-mt-(--layout-masthead-height)"
        >
          <StartingBalanceForm />
        </SectionBlock>

        <SectionBlock title="Claude" subtitle="Lançar e consultar por conversa">
          <p className="max-w-prose text-body text-text-subtle">
            Conecte o Claude (claude.ai, Desktop, celular ou Claude Code) e gerencie conexões e
            tokens.
          </p>
          <Link
            to="/preferencias/claude"
            className={buttonVariants({ variant: 'secondary', className: 'self-start' })}
          >
            <Plug aria-hidden="true" />
            Conexões e tokens do Claude
          </Link>
        </SectionBlock>

        <SectionBlock
          title="Espaço do casal"
          subtitle={partnerNameOf(me) ? `Com ${partnerNameOf(me) ?? ''}` : undefined}
        >
          {hasHousehold(me) ? (
            <p className="max-w-prose text-body text-text-subtle">
              Membros, convite e “Sair do casal” ficam no fim do{' '}
              <Link to="/" search={{ escopo: 'casal' }} className={textLinkClass}>
                espaço do casal
              </Link>
              .
            </p>
          ) : (
            <p className="max-w-prose text-body text-text-subtle">
              Você ainda não está em um casal.{' '}
              <Link to="/casal" className={textLinkClass}>
                Criar o casal
              </Link>{' '}
              ou abra o link de convite que recebeu.
            </p>
          )}
        </SectionBlock>

        <SectionBlock title="Excluir conta">
          <DeleteAccount me={me} />
        </SectionBlock>
      </div>
    </>
  );
}
