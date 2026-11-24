import type { Meta, StoryObj } from '@storybook/react-vite';
import { ApiError } from '@/lib/api-client';
import { meSandroCasal, meSandroSolo } from '@/stories/session-fixtures';
import { LoggedInApp, StoryRouter } from '@/stories/story-router';
import { ShellError, ShellPending } from './app-shell';

/**
 * O app real já logado (router + shell + rota), com `/api/me` pré-carregado. A saudação usa o
 * relógio real (fuso America/Sao_Paulo) e o nome da sessão.
 */
const meta = {
  title: 'Telas/Visão geral (logado)',
  component: LoggedInApp,
  parameters: { layout: 'fullscreen' },
  args: { me: meSandroSolo, path: '/' },
} satisfies Meta<typeof LoggedInApp>;

export default meta;
type Story = StoryObj<typeof meta>;

const mobile = { viewport: { value: 'mobile360', isRotated: false } };
const desktop = { viewport: { value: 'desktop1440', isRotated: false } };

export const SemCasal: Story = { name: 'Pessoal, sem casal (desktop)', globals: desktop };

export const SemCasalEscuro: Story = {
  name: 'Pessoal, sem casal (escuro)',
  globals: { ...desktop, theme: 'dark' },
};

export const ComCasal: Story = {
  name: 'Pessoal, com casal',
  globals: desktop,
  args: { me: meSandroCasal },
};

export const EspacoDoCasal: Story = {
  name: 'Espaço do casal (?escopo=casal)',
  globals: desktop,
  args: { me: meSandroCasal, path: '/?escopo=casal' },
};

export const Mobile: Story = { name: 'Mobile 360', globals: mobile };

export const MobileEscuro: Story = {
  name: 'Mobile 360 (escuro)',
  globals: { ...mobile, theme: 'dark' },
};

export const Preferencias: Story = {
  name: 'Preferências',
  globals: desktop,
  args: { path: '/preferencias' },
};

export const PreferenciasMobileEscuro: Story = {
  name: 'Preferências (escuro, mobile 360)',
  globals: { ...mobile, theme: 'dark' },
  args: { path: '/preferencias' },
};

export const ConferindoSessao: Story = {
  name: 'Conferindo a sessão (carregando)',
  render: () => <ShellPending />,
};

const networkError = new ApiError({
  type: 'urn:financas:problem:network_error',
  title: 'Sem conexão',
  status: 0,
  code: 'network_error',
  detail: 'Não foi possível falar com o servidor. Verifique sua conexão e tente de novo.',
});

export const ErroAoAbrir: Story = {
  name: 'Erro ao abrir o painel (rede)',
  render: () => (
    <StoryRouter>
      <ShellError error={networkError} reset={() => undefined} />
    </StoryRouter>
  ),
};

export const ErroAoAbrirEscuroMobile: Story = {
  ...ErroAoAbrir,
  name: 'Erro ao abrir o painel (escuro, mobile 360)',
  globals: { ...mobile, theme: 'dark' },
};
