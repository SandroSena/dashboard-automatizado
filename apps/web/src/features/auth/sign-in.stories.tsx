import type { Problem } from '@repo/shared';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ApiError } from '@/lib/api-client';
import { StoryRouter } from '@/stories/story-router';
import { SignInScreen } from './components/auth-screens';

const apiError = (status: number, code: string, detail: string, retryAfter?: number) =>
  new ApiError(
    { type: `urn:financas:problem:${code}`, title: 'Erro', status, code, detail } satisfies Problem,
    retryAfter,
  );

const rejectWith = (error: ApiError) => fn(() => Promise.reject(error));
/** Envio que nunca termina: mostra o estado "Entrando…". */
const pending = fn(() => new Promise<void>(() => undefined));

const mobile = { viewport: { value: 'mobile360', isRotated: false } };
const desktop = { viewport: { value: 'desktop1440', isRotated: false } };

async function fillSignIn(element: HTMLElement, password = 'senha-errada') {
  const canvas = within(element);
  await userEvent.type(canvas.getByLabelText('E-mail'), 'sandro@exemplo.com');
  await userEvent.type(canvas.getByLabelText('Senha'), password);
  await userEvent.click(canvas.getByRole('button', { name: 'Entrar' }));
}

// ── Entrar ──────────────────────────────────────────────────────────────────────────────────

const signInMeta = {
  title: 'Telas/Entrar',
  component: SignInScreen,
  parameters: { layout: 'fullscreen' },
  args: { onSubmit: fn(() => Promise.resolve()) },
  decorators: [
    (Story) => (
      <StoryRouter>
        <Story />
      </StoryRouter>
    ),
  ],
} satisfies Meta<typeof SignInScreen>;

export default signInMeta;
type SignInStory = StoryObj<typeof signInMeta>;

export const Entrar: SignInStory = { name: 'Entrar (desktop)', globals: desktop };

export const EntrarMobile: SignInStory = { name: 'Entrar (mobile 360)', globals: mobile };

export const EntrarEscuro: SignInStory = {
  name: 'Entrar (escuro)',
  globals: { ...desktop, theme: 'dark' },
};

export const EntrarEscuroMobile: SignInStory = {
  name: 'Entrar (escuro, mobile 360)',
  globals: { ...mobile, theme: 'dark' },
};

export const ErroDeCredencial: SignInStory = {
  name: 'Erro: e-mail ou senha inválidos',
  args: {
    onSubmit: rejectWith(apiError(401, 'invalid_email_or_password', 'E-mail ou senha inválidos.')),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await fillSignIn(canvasElement);
    await expect(await canvas.findByRole('alert')).toHaveTextContent('E-mail ou senha inválidos');
  },
};

export const ErroDeCredencialEscuro: SignInStory = {
  ...ErroDeCredencial,
  name: 'Erro: e-mail ou senha inválidos (escuro)',
  globals: { theme: 'dark' },
};

export const MuitasTentativas: SignInStory = {
  name: 'Erro: muitas tentativas (rate limit)',
  args: { onSubmit: rejectWith(apiError(429, 'too_many_attempts', 'Muitas tentativas.', 900)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await fillSignIn(canvasElement);
    await expect(await canvas.findByRole('status')).toHaveTextContent('15 minutos');
  },
};

export const SemConexao: SignInStory = {
  name: 'Erro: sem conexão',
  args: {
    onSubmit: rejectWith(
      apiError(
        0,
        'network_error',
        'Não foi possível falar com o servidor. Verifique sua conexão e tente de novo.',
      ),
    ),
  },
  play: async ({ canvasElement }) => {
    await fillSignIn(canvasElement);
  },
};

export const CamposInvalidos: SignInStory = {
  name: 'Validação no cliente (campos vazios)',
  globals: mobile,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Entrar' }));
    await expect(canvas.getByLabelText('E-mail')).toHaveAttribute('aria-invalid', 'true');
  },
};

export const Enviando: SignInStory = {
  args: { onSubmit: pending },
  play: async ({ canvasElement }) => {
    await fillSignIn(canvasElement, 'senha-dev-financas');
  },
};
