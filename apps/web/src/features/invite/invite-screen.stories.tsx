import type { InvitePreviewDto } from '@repo/shared';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { StoryRouter } from '@/stories/story-router';
import { InviteScreen } from './components/invite-screen';

const pending: InvitePreviewDto = {
  status: 'pending',
  householdName: 'Casa',
  invitedByName: 'Laura',
  expiresAt: '2026-12-01T15:00:00.000Z',
  emailRestricted: false,
};

const actions = { onAccept: fn(), onSignUp: fn(), onSignIn: fn() };
const mobile = { viewport: { value: 'mobile360', isRotated: false } };
const desktop = { viewport: { value: 'desktop1440', isRotated: false } };

const meta = {
  title: 'Telas/Convite',
  component: InviteScreen,
  parameters: { layout: 'fullscreen' },
  args: { view: { kind: 'pending', preview: pending, ...actions } },
  decorators: [
    (Story) => (
      <StoryRouter>
        <Story />
      </StoryRouter>
    ),
  ],
} satisfies Meta<typeof InviteScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SemLogin: Story = { name: 'Válido, sem login (desktop)', globals: desktop };

export const SemLoginMobileEscuro: Story = {
  name: 'Válido, sem login (escuro, mobile 360)',
  globals: { ...mobile, theme: 'dark' },
};

export const Logado: Story = {
  name: 'Válido, logado',
  globals: desktop,
  args: {
    view: {
      kind: 'pending',
      preview: { ...pending, emailRestricted: true },
      viewer: { displayName: 'Ana', email: 'ana@exemplo.com' },
      ...actions,
    },
  },
};

export const ErroAoAceitar: Story = {
  name: 'Logado, erro ao aceitar',
  args: {
    view: {
      kind: 'pending',
      preview: pending,
      viewer: { displayName: 'Ana', email: 'ana@exemplo.com' },
      acceptError: 'Você já faz parte de um casal.',
      ...actions,
    },
  },
};

export const Expirado: Story = {
  args: { view: { kind: 'closed', status: 'expired' } },
  globals: desktop,
};

export const JaUsado: Story = {
  name: 'Já usado',
  args: { view: { kind: 'closed', status: 'accepted' } },
};

export const NaoEncontrado: Story = {
  name: 'Não encontrado / link incompleto',
  args: { view: { kind: 'not-found' } },
  globals: mobile,
};

export const MuitasTentativas: Story = {
  name: 'Muitas tentativas',
  args: {
    view: {
      kind: 'rate-limited',
      message: 'Muitas tentativas. Tente de novo em 1 minuto.',
    },
  },
};

export const Carregando: Story = { args: { view: { kind: 'loading' } } };
