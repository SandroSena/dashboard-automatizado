import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { useTheme } from '@/app/providers/theme-provider';
import { AVATAR_PHOTO } from '@/stories/avatar-fixture';
import { sessionUser } from '@/stories/fixtures';
import { AccountMenu, type AccountMenuProps } from './account-menu';

type DemoProps = Omit<AccountMenuProps, 'theme' | 'onThemeChange' | 'accent' | 'onAccentChange'>;

/** Ligado ao ThemeProvider: trocar tema/destaque no menu muda o canvas ao vivo. */
function ConnectedAccountMenu(props: DemoProps) {
  const { theme, setTheme, accent, setAccent } = useTheme();
  return (
    <AccountMenu
      {...props}
      theme={theme}
      onThemeChange={setTheme}
      accent={accent}
      onAccentChange={setAccent}
    />
  );
}

const meta = {
  title: 'Layout/AccountMenu',
  component: ConnectedAccountMenu,
  args: {
    displayName: sessionUser.displayName,
    email: sessionUser.email,
    member: 1,
    activeConnectors: 2,
    partnerName: sessionUser.partnerName,
    onOpenPreferences: fn(),
    onOpenConnectors: fn(),
    onOpenCouple: fn(),
    onSignOut: fn(),
    // Atalho da foto (como no app): "Adicionar foto" sem foto; "Trocar"/"Remover" com foto.
    photo: { onFile: fn(), onRemove: fn() },
  },
  decorators: [
    (Story) => (
      <div className="flex min-h-130 justify-end p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ConnectedAccountMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Fechado: Story = {};

export const Aberto: Story = { args: { defaultOpen: true } };

export const ComFoto: Story = {
  name: 'Com foto de perfil',
  args: { defaultOpen: true, avatarUrl: AVATAR_PHOTO },
};

export const ComFotoEscuro: Story = {
  name: 'Com foto de perfil (escuro)',
  args: { defaultOpen: true, avatarUrl: AVATAR_PHOTO },
  globals: { theme: 'dark' },
};

export const EnviandoFoto: Story = {
  name: 'Enviando a foto (prévia esmaecida no botão)',
  args: { avatarUrl: AVATAR_PHOTO, photo: { onFile: fn(), onRemove: fn(), uploading: true } },
};

export const MobileFolhaComFoto: Story = {
  name: 'Mobile (folha inferior, com foto)',
  args: { presentation: 'sheet', compact: true, defaultOpen: true, avatarUrl: AVATAR_PHOTO },
  globals: { viewport: { value: 'mobile360', isRotated: false } },
};

export const AbertoEscuro: Story = {
  name: 'Aberto (escuro)',
  args: { defaultOpen: true },
  globals: { theme: 'dark' },
};

export const SemCasal: Story = {
  name: 'Sem casal (outro usuário)',
  args: {
    defaultOpen: true,
    displayName: 'Laura',
    email: 'laura@exemplo.com',
    member: 2,
    partnerName: undefined,
    activeConnectors: 0,
  },
};

export const MobileFolha: Story = {
  name: 'Mobile (folha inferior)',
  args: { presentation: 'sheet', compact: true, defaultOpen: true },
  globals: { viewport: { value: 'mobile360', isRotated: false } },
};

export const MobileFolhaEscuro: Story = {
  name: 'Mobile (folha inferior, escuro)',
  args: { presentation: 'sheet', compact: true, defaultOpen: true },
  globals: { viewport: { value: 'mobile360', isRotated: false }, theme: 'dark' },
};
