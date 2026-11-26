import { waitFor } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import { findRequest, meSolo, problem, server, session } from '@/test/api-mocks';
import { currentHref, renderApp, type AppHarness } from '@/test/render-app';

const GREETING = /^(Bom dia|Boa tarde|Boa noite), Sandro$/;

async function signInAs({ user, screen }: AppHarness, password = 'senha-dev-financas') {
  await user.type(await screen.findByLabelText('E-mail'), 'sandro@exemplo.com');
  await user.type(screen.getByLabelText('Senha'), password);
  await user.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('Entrar', () => {
  it('layout editorial: linha de edição com a data de hoje em São Paulo, a marca e o slogan', async () => {
    const app = renderApp('/entrar');
    await app.screen.findByRole('heading', { level: 1, name: 'Entrar' });
    const today = new Intl.DateTimeFormat('pt-BR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'America/Sao_Paulo',
    }).format(new Date());
    expect(app.screen.getByText(`Edição de ${today}`)).toBeInTheDocument();
    expect(app.screen.getByText('São Paulo')).toBeInTheDocument();
    expect(app.screen.getByText('Finanças')).toHaveClass('inline-block');
    expect(app.screen.getByText(/uma boa página de jornal/)).toBeInTheDocument();
    // O botão troca de estado (texto → girando → "Pronto"); começa no texto.
    expect(app.screen.getByRole('button', { name: 'Entrar' })).toHaveAttribute(
      'data-morph',
      'idle',
    );
  });

  it('entra com e-mail e senha e chega na visão geral com a saudação do usuário', async () => {
    const app = renderApp('/entrar');
    await signInAs(app);

    expect(
      await app.screen.findByRole('heading', { level: 1, name: GREETING }),
    ).toBeInTheDocument();
    expect(app.history.location.pathname).toBe('/');
    expect(findRequest('POST', '/api/auth/sign-in/email')?.body).toEqual({
      email: 'sandro@exemplo.com',
      password: 'senha-dev-financas',
    });
  });

  it('volta para o destino guardado em ?redirect= depois de entrar', async () => {
    const app = renderApp('/preferencias');
    await waitFor(() => {
      expect(currentHref(app.history)).toBe('/entrar?redirect=%2Fpreferencias');
    });
    await signInAs(app);
    expect(
      await app.screen.findByRole('heading', { level: 1, name: 'Preferências' }),
    ).toBeVisible();
  });

  it('ignora ?redirect= para outro site (open redirect)', async () => {
    const app = renderApp('/entrar?redirect=%2F%2Fevil.example');
    await signInAs(app);
    await app.screen.findByRole('heading', { level: 1, name: GREETING });
    expect(app.history.location.pathname).toBe('/');
  });

  it('erro de credencial: mensagem genérica focada e senha limpa', async () => {
    const app = renderApp('/entrar');
    await signInAs(app, 'errada-errada');

    const alert = await app.screen.findByRole('alert');
    expect(alert).toHaveTextContent('E-mail ou senha inválidos');
    await waitFor(() => {
      expect(alert).toHaveFocus();
    });
    expect(app.screen.getByLabelText('Senha')).toHaveValue('');
    expect(app.screen.getByLabelText('E-mail')).toHaveValue('sandro@exemplo.com');
  });

  it('a marca é revelada só na 1ª tela de entrada da sessão (Entrar → Criar conta não repete)', async () => {
    window.sessionStorage.clear();
    const app = renderApp('/entrar');
    await app.screen.findByRole('heading', { level: 1, name: 'Entrar' });
    expect(app.screen.getByText('Finanças')).toHaveAttribute('data-enter', 'reveal');
    await app.user.click(app.screen.getByRole('link', { name: 'Criar conta' }));
    await app.screen.findByRole('heading', { level: 1, name: 'Criar conta' });
    expect(app.screen.getByText('Finanças')).not.toHaveAttribute('data-enter');
    // Só o formulário faz um fade curto.
    expect(app.screen.getByRole('main')).toHaveAttribute('data-enter', 'fade');
  });

  it('depois de um erro o botão volta a "Entrar", habilitado, e a nova tentativa entra', async () => {
    const app = renderApp('/entrar');
    await signInAs(app, 'errada-errada');
    await app.screen.findByRole('alert');
    // Nada de "Pronto" depois de um erro: o botão volta ao texto e aceita outra tentativa.
    const button = app.screen.getByRole('button', { name: 'Entrar' });
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('data-morph', 'idle');
    expect(app.screen.queryByRole('button', { name: 'Pronto' })).not.toBeInTheDocument();
    await app.user.type(app.screen.getByLabelText('Senha'), 'senha-dev-financas');
    await app.user.click(button);
    expect(
      await app.screen.findByRole('heading', { level: 1, name: GREETING }),
    ).toBeInTheDocument();
  });

  it('rate limit: explica a pausa com o tempo do Retry-After', async () => {
    server.use(
      http.post('*/api/auth/sign-in/email', () =>
        problem(429, 'too_many_attempts', 'Muitas tentativas.', {
          headers: { 'retry-after': '900' },
        }),
      ),
    );
    const app = renderApp('/entrar');
    await signInAs(app, 'qualquer-coisa');

    // Bloqueio temporário: aviso em tom warning (status), focado.
    const notice = await app.screen.findByRole('status');
    expect(notice).toHaveTextContent('Muitas tentativas');
    expect(notice).toHaveTextContent('Tente de novo em 15 minutos.');
    await waitFor(() => {
      expect(notice).toHaveFocus();
    });
  });

  it('valida no cliente com o schema compartilhado e foca o primeiro campo com erro', async () => {
    const { user, screen } = renderApp('/entrar');
    await user.click(await screen.findByRole('button', { name: 'Entrar' }));

    const email = screen.getByLabelText('E-mail');
    await waitFor(() => {
      expect(email).toHaveFocus();
    });
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription(/Informe um e-mail válido/);
    expect(screen.getByLabelText('Senha')).toHaveAccessibleDescription('Informe sua senha.');
    expect(findRequest('POST', '/api/auth/sign-in/email')).toBeUndefined();
  });

  it('mostrar senha alterna o tipo do campo', async () => {
    const { user, screen } = renderApp('/entrar');
    const password = await screen.findByLabelText('Senha');
    const toggle = screen.getByRole('button', { name: 'Mostrar senha' });
    expect(password).toHaveAttribute('type', 'password');
    await user.click(toggle);
    expect(password).toHaveAttribute('type', 'text');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
  });

  it('quem já tem sessão não vê o login', async () => {
    session.user = meSolo;
    const { screen, history } = renderApp('/entrar');
    await screen.findByRole('heading', { level: 1, name: GREETING });
    expect(history.location.pathname).toBe('/');
  });
});

describe('Criar conta', () => {
  async function fill({ user, screen }: AppHarness) {
    await user.type(await screen.findByLabelText('Como podemos te chamar?'), 'Laura');
    await user.type(screen.getByLabelText('E-mail'), 'laura@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), 'uma frase bem longa');
    await user.click(screen.getByRole('button', { name: 'Criar conta' }));
  }

  it('cria a conta e abre a visão geral com o nome escolhido', async () => {
    const app = renderApp('/criar-conta');
    await fill(app);
    expect(
      await app.screen.findByRole('heading', { level: 1, name: /, Laura$/ }),
    ).toBeInTheDocument();
    expect(findRequest('POST', '/api/auth/sign-up/email')?.body).toEqual({
      name: 'Laura',
      email: 'laura@exemplo.com',
      password: 'uma frase bem longa',
    });
  });

  it('erro de campo vindo do servidor vai para o campo certo e recebe o foco', async () => {
    server.use(
      http.post('*/api/auth/sign-up/email', () =>
        problem(400, 'password_too_common', 'Essa senha é muito comum. Escolha outra.'),
      ),
    );
    const app = renderApp('/criar-conta');
    await fill(app);

    const password = app.screen.getByLabelText('Senha');
    await waitFor(() => {
      expect(password).toHaveAccessibleDescription(/Essa senha é muito comum\. Escolha outra\./);
    });
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password).toHaveFocus();
    expect(app.screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('erros em `errors[]` (problem+json) também são mapeados por campo', async () => {
    server.use(
      http.post('*/api/auth/sign-up/email', () =>
        problem(422, 'validation_error', 'Dados inválidos.', {
          errors: [{ path: 'body.email', message: 'E-mail já usado por outra conta.' }],
        }),
      ),
    );
    const app = renderApp('/criar-conta');
    await fill(app);
    await waitFor(() => {
      expect(app.screen.getByLabelText('E-mail')).toHaveAccessibleDescription(
        'E-mail já usado por outra conta.',
      );
    });
  });

  it('cadastro fechado: avisa que precisa de autorização ou convite', async () => {
    server.use(
      http.post('*/api/auth/sign-up/email', () =>
        problem(403, 'signup_not_allowed', 'Cadastro fechado.'),
      ),
    );
    const app = renderApp('/criar-conta');
    await fill(app);
    const notice = await app.screen.findByRole('status');
    expect(notice).toHaveTextContent('Cadastro só com autorização ou convite');
    await waitFor(() => {
      expect(notice).toHaveFocus();
    });
    // O botão não fica em "Pronto": volta ao texto, habilitado.
    const button = app.screen.getByRole('button', { name: 'Criar conta' });
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('data-morph', 'idle');
  });

  it('repassa o token de #convite= ao cadastro e abre o casal', async () => {
    const app = renderApp('/criar-conta#convite=tok-123');
    expect(await app.screen.findByText('Cadastro com convite')).toBeInTheDocument();
    await fill(app);
    await app.screen.findByRole('heading', { level: 1, name: /, Laura$/ });
    expect(findRequest('POST', '/api/auth/sign-up/email')?.body).toMatchObject({
      inviteToken: 'tok-123',
    });
  });

  it('dica de senha marca o requisito de tamanho quando atendido', async () => {
    const { user, screen } = renderApp('/criar-conta');
    const password = await screen.findByLabelText('Senha');
    expect(password).toHaveAccessibleDescription(/Pelo menos 10 caracteres/);
    expect(screen.queryByText('(atendido)')).not.toBeInTheDocument();
    await user.type(password, '1234567890');
    expect(screen.getByText('(atendido)')).toBeInTheDocument();
  });
});
