import type { FormAlertTone } from '@/components/ui/form-alert';
import { CLIENT_ERROR_CODES, errorMessage, formatRetryAfter, isApiError } from '@/lib/api-client';

export interface AuthAlert {
  tone: FormAlertTone;
  title: string;
  body?: string;
  /** Sugere ir para a tela de entrar (cadastro de e-mail que talvez já exista). */
  suggestSignIn?: boolean;
}

/** Códigos do problem+json das rotas `/api/auth/*` (Better Auth, em minúsculas). */
export const AUTH_CODES = {
  invalidCredentials: 'invalid_email_or_password',
  signupNotAllowed: 'signup_not_allowed',
  userExists: ['user_already_exists', 'user_already_exists_use_another_email'],
  invalidDisplayName: 'invalid_display_name',
  invalidEmail: 'invalid_email',
  passwordTooShort: 'password_too_short',
  passwordTooLong: 'password_too_long',
  passwordTooCommon: 'password_too_common',
} as const;

function rateLimitAlert(error: unknown): AuthAlert {
  const seconds = isApiError(error) ? error.retryAfterSeconds : undefined;
  // Bloqueio temporário, não erro de quem digitou (design-system §15).
  return {
    tone: 'warning',
    title: 'Muitas tentativas',
    body: `Por segurança, pausamos novas tentativas. ${formatRetryAfter(seconds)}`,
  };
}

function commonAlert(error: unknown): AuthAlert | undefined {
  if (!isApiError(error)) return undefined;
  if (error.status === 429) return rateLimitAlert(error);
  if (error.code === CLIENT_ERROR_CODES.network) {
    return { tone: 'error', title: 'Sem conexão', body: errorMessage(error) };
  }
  return undefined;
}

/** Erro geral do login: sempre genérico (não revela se o e-mail existe). */
export function signInAlert(error: unknown): AuthAlert {
  const common = commonAlert(error);
  if (common) return common;
  if (isApiError(error) && error.status === 401) {
    return {
      tone: 'error',
      title: 'E-mail ou senha inválidos',
      body: 'Confira os dados e tente de novo.',
    };
  }
  return { tone: 'error', title: 'Não foi possível entrar', body: errorMessage(error) };
}

/** Erro geral do cadastro (os de campo vão para o próprio campo). */
export function signUpAlert(error: unknown): AuthAlert {
  const common = commonAlert(error);
  if (common) return common;
  if (isApiError(error) && error.code === AUTH_CODES.signupNotAllowed) {
    return {
      tone: 'warning',
      title: 'Cadastro só com autorização ou convite',
      body:
        'Este e-mail ainda não pode criar conta. Peça o link de convite a quem já usa o ' +
        'Finanças com você, ou fale com quem administra o app.',
    };
  }
  if (isApiError(error) && (AUTH_CODES.userExists as readonly string[]).includes(error.code)) {
    return {
      tone: 'error',
      title: 'Não foi possível concluir o cadastro',
      body: 'Se você já tem uma conta, entre com seu e-mail e senha.',
      suggestSignIn: true,
    };
  }
  return {
    tone: 'error',
    title: 'Não foi possível concluir o cadastro',
    body: errorMessage(error),
  };
}
