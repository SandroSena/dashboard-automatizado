import { accentPresets } from '@repo/tokens';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createRoute } from '@tanstack/react-router';
import { useTheme } from '@/app/providers/theme-provider';
import { authenticatedRoute } from '@/app/routes/authenticated-route';
import { accentSwatchClass } from '@/components/layout/account-menu';
import { SectionBlock } from '@/components/ui/section-header';
import { meQueryOptions } from '@/lib/session';
import { DisplayNameForm } from '../components/display-name-form';
import { cn } from '@/lib/utils';
import { themePreferences, type ThemePreference } from '@/stores/ui-store';

const THEME_LABEL: Record<ThemePreference, { label: string; hint: string }> = {
  light: { label: 'Claro', hint: 'Tinta sobre papel' },
  dark: { label: 'Escuro', hint: 'Papel sobre tinta' },
  system: { label: 'Automático', hint: 'Segue o sistema' },
};

const optionClass = cn(
  'transition-fast flex min-h-10 cursor-pointer items-center gap-3 rounded-control border border-border px-3 py-2',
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
      <div>
        <p className="text-overline text-text-subtle uppercase">Sua conta</p>
        <h1 className="mt-1 font-display text-display text-text opsz-display">Preferências</h1>
        <p className="mt-2 text-body text-text-subtle">
          Tema e cor de destaque ficam salvos neste navegador.
        </p>
      </div>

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
                  <span className="ml-auto text-body-sm text-text-subtle">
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
          <DisplayNameForm me={me} />
          <dl>
            <dt className="text-label text-text-subtle">E-mail</dt>
            <dd className="mt-1 text-body break-all text-text">{me.email}</dd>
          </dl>
        </SectionBlock>
      </div>
    </>
  );
}

export const preferencesRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/preferencias',
  component: PreferencesPage,
});
