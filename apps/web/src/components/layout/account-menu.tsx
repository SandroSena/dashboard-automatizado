import { accentPresets, type AccentPresetId } from '@repo/tokens';
import { ChevronDown, LogOut, Plug, SlidersHorizontal, Users } from 'lucide-react';
import { DropdownMenu as Menu } from 'radix-ui';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { Avatar, type MemberOrder } from '@/components/ui/avatar';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import type { ThemePreference } from '@/stores/ui-store';

export interface AccountMenuProps {
  /** `display_name` de quem está logado — nunca um nome fixo. */
  displayName: string;
  email: string;
  /** Cor do avatar: ordem de entrada no casal (fora de um casal: 1). */
  member?: MemberOrder;
  /** Foto de perfil (`me.avatarUrl`); sem foto → iniciais. */
  avatarUrl?: string | null;
  theme: ThemePreference;
  onThemeChange: (theme: ThemePreference) => void;
  accent: AccentPresetId;
  onAccentChange: (accent: AccentPresetId) => void;
  onOpenPreferences: () => void;
  /** Ausente enquanto a tela não existe: o item some do menu. */
  onOpenConnectors?: () => void;
  /** Quantidade de tokens/conectores ativos ("2 ativos"). */
  activeConnectors?: number;
  /** Ausente enquanto a tela não existe: o item some do menu. */
  onOpenCouple?: () => void;
  /** Nome do outro membro ("com Laura"); ausente quando ainda não há casal. */
  partnerName?: string;
  onSignOut: () => void;
  /** `dropdown` (desktop), `sheet` (folha inferior no mobile). */
  presentation?: 'dropdown' | 'sheet';
  /** Esconde o nome ao lado do avatar (cabeçalho mobile). */
  compact?: boolean;
  /** Controle externo (stories). */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const themeOptions: { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
  { value: 'system', label: 'Automático' },
];

/** Bolinhas de destaque: cor = o próprio token derivado de cada preset. */
export const accentSwatchClass: Record<AccentPresetId, string> = {
  'azul-tinta': 'bg-(--swatch-azul-tinta)',
  petroleo: 'bg-(--swatch-petroleo)',
  musgo: 'bg-(--swatch-musgo)',
  ameixa: 'bg-(--swatch-ameixa)',
  vinho: 'bg-(--swatch-vinho)',
  grafite: 'bg-(--swatch-grafite)',
};

const isTheme = (v: string): v is ThemePreference => themeOptions.some((o) => o.value === v);
const isAccent = (v: string): v is AccentPresetId => accentPresets.some((p) => p.id === v);

const itemClass = cn(
  'flex min-h-10 w-full cursor-pointer items-center gap-2.5 px-4 py-2 text-left whitespace-nowrap text-body text-text outline-none select-none transition-fast',
  'hover:bg-interaction-hover focus-visible:bg-interaction-hover data-[highlighted]:bg-interaction-hover',
  '[&>svg]:size-(--size-icon-md) [&>svg]:shrink-0 [&>svg]:text-text-subtle',
);

const sectionLabelClass = 'px-4 pt-3 pb-1 text-overline text-text-subtle uppercase';

function Trigger({
  displayName,
  member,
  avatarUrl,
  compact,
  ...props
}: {
  displayName: string;
  member: MemberOrder;
  avatarUrl: string | null;
  compact: boolean;
} & ComponentProps<'button'>) {
  return (
    <button
      type="button"
      aria-label={`Conta de ${displayName}`}
      className={cn(
        'focus-ring transition-fast inline-flex h-(--size-control-lg) cursor-pointer items-center gap-2 rounded-full text-body font-semibold text-text',
        compact ? 'p-0' : 'pr-2 hover:bg-interaction-hover',
      )}
      {...props}
    >
      <Avatar displayName={displayName} member={member} src={avatarUrl} />
      {compact ? null : (
        <>
          <span className="max-w-40 truncate">{displayName}</span>
          <ChevronDown aria-hidden="true" className="size-4 text-text-subtle" />
        </>
      )}
    </button>
  );
}

function Identity({
  displayName,
  email,
  member,
  avatarUrl,
  inSheet = false,
}: {
  displayName: string;
  email: string;
  member: MemberOrder;
  avatarUrl: string | null;
  /** Na folha, reserva o canto do botão Fechar (X de 40px). */
  inSheet?: boolean;
}) {
  return (
    <div className={cn('flex items-center gap-3 px-4', inSheet ? 'pt-0 pr-14 pb-3' : 'py-3')}>
      <Avatar displayName={displayName} member={member} src={avatarUrl} />
      <div className="min-w-0 leading-tight">
        <p className="truncate text-body font-semibold text-text">{displayName}</p>
        <p className="truncate text-body-sm text-text-subtle">{email}</p>
      </div>
    </div>
  );
}

const segmentClass = cn(
  'inline-flex h-7 cursor-pointer items-center rounded-sm px-2 text-body-sm font-medium text-text outline-none transition-fast press',
  'hover:bg-interaction-hover data-[highlighted]:bg-interaction-hover focus-visible:bg-interaction-hover',
  'aria-checked:bg-accent aria-checked:text-accent-contrast data-[state=checked]:bg-accent data-[state=checked]:text-accent-contrast',
);

const swatchItemClass = cn(
  'inline-flex size-7 cursor-pointer items-center justify-center rounded-full outline-none',
  'data-[highlighted]:ring-2 data-[highlighted]:ring-focus focus-visible:ring-2 focus-visible:ring-focus',
);

function Swatch({ id, checked }: { id: AccentPresetId; checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'block size-5 rounded-full',
        accentSwatchClass[id],
        checked && 'ring-2 ring-text ring-offset-2 ring-offset-surface-overlay',
      )}
    />
  );
}

function Meta({ children }: { children: ReactNode }) {
  return (
    <span className="ml-auto pl-2 text-label whitespace-nowrap text-text-subtle">{children}</span>
  );
}

/**
 * Menu da conta (seção 11): identidade, Preferências (tema + destaque), tokens do Claude,
 * espaço do casal e Sair por último. Enter/Espaço abre, setas navegam, Esc fecha e
 * devolve o foco ao avatar. No mobile o mesmo conteúdo abre numa folha inferior.
 */
export function AccountMenu(props: AccountMenuProps) {
  const {
    displayName,
    email,
    member = 1,
    avatarUrl = null,
    theme,
    onThemeChange,
    accent,
    onAccentChange,
    onOpenPreferences,
    onOpenConnectors,
    activeConnectors,
    onOpenCouple,
    partnerName,
    onSignOut,
    presentation = 'dropdown',
    compact = false,
    open,
    defaultOpen,
    onOpenChange,
  } = props;

  const uid = useId();
  const themeLabelId = `${uid}-theme`;
  const accentLabelId = `${uid}-accent`;

  const connectorsMeta =
    activeConnectors === undefined
      ? null
      : activeConnectors === 1
        ? '1 ativo'
        : `${String(activeConnectors)} ativos`;

  if (presentation === 'sheet') {
    return (
      <Sheet open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
        <SheetTrigger asChild>
          <Trigger
            displayName={displayName}
            member={member}
            avatarUrl={avatarUrl}
            compact={compact}
          />
        </SheetTrigger>
        <SheetContent aria-describedby={undefined}>
          <SheetTitle className="sr-only">Conta</SheetTitle>
          <SheetDescription className="sr-only">
            Preferências e conta de {displayName}
          </SheetDescription>
          <Identity
            displayName={displayName}
            email={email}
            member={member}
            avatarUrl={avatarUrl}
            inSheet
          />
          <div className="hairline-t pb-2">
            <p className={sectionLabelClass}>Preferências</p>
            <div className="flex items-center justify-between gap-3 px-4 py-2">
              <span id={themeLabelId} className="text-body whitespace-nowrap text-text">
                Tema
              </span>
              <div
                role="radiogroup"
                aria-labelledby={themeLabelId}
                className="inline-flex gap-0.5 rounded-control border border-border-input p-0.5"
              >
                {themeOptions.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    role="radio"
                    aria-checked={theme === o.value}
                    className={cn(segmentClass, 'focus-ring h-(--size-control-lg) px-3')}
                    onClick={() => {
                      onThemeChange(o.value);
                    }}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2">
              <span id={accentLabelId} className="text-body whitespace-nowrap text-text">
                Cor de destaque
              </span>
              <div role="radiogroup" aria-labelledby={accentLabelId} className="flex gap-0.5">
                {accentPresets.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={accent === p.id}
                    aria-label={p.label}
                    className={cn(swatchItemClass, 'focus-ring size-10')}
                    onClick={() => {
                      onAccentChange(p.id);
                    }}
                  >
                    <Swatch id={p.id} checked={accent === p.id} />
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              className={cn(itemClass, 'focus-ring')}
              onClick={onOpenPreferences}
            >
              <SlidersHorizontal aria-hidden="true" />
              Todas as preferências
            </button>
          </div>
          {onOpenConnectors || onOpenCouple ? (
            <div className="hairline-t py-2">
              {onOpenConnectors ? (
                <button
                  type="button"
                  className={cn(itemClass, 'focus-ring')}
                  onClick={onOpenConnectors}
                >
                  <Plug aria-hidden="true" />
                  Tokens do Claude e conectores
                  {connectorsMeta ? <Meta>{connectorsMeta}</Meta> : null}
                </button>
              ) : null}
              {onOpenCouple ? (
                <button
                  type="button"
                  className={cn(itemClass, 'focus-ring')}
                  onClick={onOpenCouple}
                >
                  <Users aria-hidden="true" />
                  Espaço do casal
                  {partnerName ? <Meta>com {partnerName}</Meta> : null}
                </button>
              ) : null}
            </div>
          ) : null}
          <div className="hairline-t py-2">
            <button type="button" className={cn(itemClass, 'focus-ring')} onClick={onSignOut}>
              <LogOut aria-hidden="true" />
              Sair
            </button>
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Menu.Root open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange} modal={false}>
      <Menu.Trigger asChild>
        <Trigger
          displayName={displayName}
          member={member}
          avatarUrl={avatarUrl}
          compact={compact}
        />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={8}
          collisionPadding={16}
          aria-label={`Conta de ${displayName}`}
          className={cn(
            'z-50 w-(--size-overlay-menu) max-w-[calc(100vw-var(--space-400))] overflow-hidden rounded-overlay border border-border',
            'bg-surface-overlay text-text shadow-overlay',
            'origin-(--radix-dropdown-menu-content-transform-origin) data-[state=open]:animate-popover-in data-[state=closed]:animate-popover-out',
          )}
        >
          <Menu.Label asChild>
            <div>
              <Identity
                displayName={displayName}
                email={email}
                member={member}
                avatarUrl={avatarUrl}
              />
            </div>
          </Menu.Label>
          <Menu.Separator className="h-px bg-border" />
          <Menu.Group>
            <Menu.Label className={sectionLabelClass}>Preferências</Menu.Label>
            <div className="flex items-center justify-between gap-3 px-4 py-1.5">
              <span className="text-body whitespace-nowrap text-text" id={themeLabelId}>
                Tema
              </span>
              <Menu.RadioGroup
                value={theme}
                onValueChange={(v) => {
                  if (isTheme(v)) onThemeChange(v);
                }}
                aria-labelledby={themeLabelId}
                className="inline-flex gap-0.5 rounded-control border border-border-input p-0.5"
              >
                {themeOptions.map((o) => (
                  <Menu.RadioItem
                    key={o.value}
                    value={o.value}
                    className={segmentClass}
                    onSelect={(e) => {
                      e.preventDefault(); // mantém o menu aberto para comparar
                    }}
                  >
                    {o.label}
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-1.5">
              <span className="text-body whitespace-nowrap text-text" id={accentLabelId}>
                Cor de destaque
              </span>
              <Menu.RadioGroup
                value={accent}
                onValueChange={(v) => {
                  if (isAccent(v)) onAccentChange(v);
                }}
                aria-labelledby={accentLabelId}
                className="flex gap-0.5"
              >
                {accentPresets.map((p) => (
                  <Menu.RadioItem
                    key={p.id}
                    value={p.id}
                    aria-label={p.label}
                    className={swatchItemClass}
                    onSelect={(e) => {
                      e.preventDefault();
                    }}
                  >
                    <Swatch id={p.id} checked={accent === p.id} />
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
            </div>
            <Menu.Item className={itemClass} onSelect={onOpenPreferences}>
              <SlidersHorizontal aria-hidden="true" />
              Todas as preferências
            </Menu.Item>
          </Menu.Group>
          {onOpenConnectors || onOpenCouple ? (
            <Menu.Separator className="my-1 h-px bg-border" />
          ) : null}
          {onOpenConnectors ? (
            <Menu.Item className={itemClass} onSelect={onOpenConnectors}>
              <Plug aria-hidden="true" />
              Tokens do Claude e conectores
              {connectorsMeta ? <Meta>{connectorsMeta}</Meta> : null}
            </Menu.Item>
          ) : null}
          {onOpenCouple ? (
            <Menu.Item className={itemClass} onSelect={onOpenCouple}>
              <Users aria-hidden="true" />
              Espaço do casal
              {partnerName ? <Meta>com {partnerName}</Meta> : null}
            </Menu.Item>
          ) : null}
          <Menu.Separator className="my-1 h-px bg-border" />
          <Menu.Item className={cn(itemClass, 'mb-1')} onSelect={onSignOut}>
            <LogOut aria-hidden="true" />
            Sair
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
