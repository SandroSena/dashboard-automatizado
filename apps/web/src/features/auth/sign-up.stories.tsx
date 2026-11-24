import type { Problem } from '@repo/shared';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ApiError } from '@/lib/api-client';
import { StoryRouter } from '@/stories/story-router';
import { SignUpScreen } from './components/auth-screens';

const apiError = (status: number, code: string, detail: string, retryAfter?: number) =>
  new ApiError(
    { type: `urn:financas:problem:${code}`, title: 'Erro', status, code, detail } satisfies Problem,
    retryAfter,
  );

const rejectWith = (error: ApiError) => fn(() => Promise.reject(error));

const mobile = { viewport: { value: 'mobile360', isRotated: false } };
const desktop = { viewport: { value: 'desktop1440', isRotated: false } };

async function fillSignUp(element: HTMLElement, password = 'uma frase bem longa') {
  const canvas = within(element);
  await userEvent.type(canvas.getByLabelText('Como podemos te chamar?'), 'Laura');
  await userEvent.type(canvas.getByLabelText('E-mail'), 'laura@exemplo.com');
  await userEvent.type(canvas.getByLabelText('Senha'), password);
  await userEvent.click(canvas.getByRole('button', { name: 'Criar conta' }));
}

const meta = {
  title: 'Telas/Criar conta',
  component: SignUpScreen,
  parameters: { layout: 'fullscreen' },
  args: { onSubmit: fn(() => Promise.resolve()) },
  decorators: [
    (Story) => (
      <StoryRouter>
        <Story />
      </StoryRouter>
    ),
  ],
} satisfies Meta<typeof SignUpScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CriarConta: Story = { name: 'Criar conta (desktop)', globals: desktop };

export const Mobile: Story = { name: 'Criar conta (mobile 360)', globals: mobile };

export const Escuro: Story = {
  name: 'Criar conta (escuro)',
  globals: { ...desktop, theme: 'dark' },
};

export const ComConvite: Story = {
  name: 'Com convite (#convite=)',
  args: { inviteToken: 'tok-exemplo' },
};

export const DicaDeSenhaAtendida: Story = {
  name: 'Dica de senha atendida',
  play: async ({ canvasElement }) => {
    await userEvent.type(within(canvasElement).getByLabelText('Senha'), 'uma frase bem longa');
  },
};

export const ErroDeCampo: Story = {
  name: 'Erro de campo do servidor (senha comum)',
  args: {
    onSubmit: rejectWith(
      apiError(400, 'password_too_common', 'Essa senha é muito comum. Escolha outra.'),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await fillSignUp(canvasElement, '1234567890');
    await expect(canvas.getByLabelText('Senha')).toHaveAttribute('aria-invalid', 'true');
  },
};

export const ErroDeCampoEscuroMobile: Story = {
  ...ErroDeCampo,
  name: 'Erro de campo do servidor (escuro, mobile 360)',
  globals: { ...mobile, theme: 'dark' },
};

export const CadastroFechado: Story = {
  name: 'Cadastro fechado (sem autorização/convite)',
  args: {
    onSubmit: rejectWith(
      apiError(403, 'signup_not_allowed', 'Cadastro fechado: use um convite válido.'),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await fillSignUp(canvasElement);
    await expect(await canvas.findByRole('status')).toHaveTextContent('convite');
  },
};

export const CadastroFechadoEscuro: Story = {
  ...CadastroFechado,
  name: 'Cadastro fechado (escuro)',
  globals: { theme: 'dark' },
};

export const MuitasTentativas: Story = {
  name: 'Muitas tentativas (rate limit)',
  args: { onSubmit: rejectWith(apiError(429, 'too_many_requests', 'Muitas tentativas.', 3600)) },
  play: async ({ canvasElement }) => {
    await fillSignUp(canvasElement);
  },
};

export const CampoInvalido: Story = {
  name: 'Validação no cliente (campos vazios)',
  globals: mobile,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Criar conta' }));
  },
};
