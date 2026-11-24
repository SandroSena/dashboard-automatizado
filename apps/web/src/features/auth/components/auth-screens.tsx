import type { SignInBody, SignUpBody } from '@repo/shared';
import { Link } from '@tanstack/react-router';
import { FormAlert } from '@/components/ui/form-alert';
import { textLinkClass } from '@/components/ui/text-link';
import { AuthLayout } from '@/components/layout/auth-layout';
import { SignInForm } from './sign-in-form';
import { SignUpForm } from './sign-up-form';

export interface SignInScreenProps {
  onSubmit: (values: SignInBody) => Promise<void>;
}

/** Tela "Entrar" completa (usada pela rota e pelas stories). */
export function SignInScreen({ onSubmit }: SignInScreenProps) {
  return (
    <AuthLayout
      documentTitle="Entrar · Finanças"
      overline="Que bom ver você de novo"
      title="Entrar"
      lead="Use o e-mail e a senha da sua conta."
      footer={
        <p>
          Ainda não tem conta?{' '}
          <Link to="/criar-conta" className={textLinkClass}>
            Criar conta
          </Link>
        </p>
      }
    >
      <SignInForm onSubmit={onSubmit} />
    </AuthLayout>
  );
}

export interface SignUpScreenProps {
  onSubmit: (values: SignUpBody) => Promise<void>;
  /** Token de `?convite=`. */
  inviteToken?: string;
}

/** Tela "Criar conta" completa (usada pela rota e pelas stories). */
export function SignUpScreen({ onSubmit, inviteToken }: SignUpScreenProps) {
  return (
    <AuthLayout
      documentTitle="Criar conta · Finanças"
      overline={inviteToken ? 'Você recebeu um convite' : 'Primeiro acesso'}
      title="Criar conta"
      lead={
        inviteToken
          ? 'Crie sua conta para usar o link de convite que recebeu.'
          : 'O cadastro é fechado: só e-mails autorizados ou quem recebeu um convite.'
      }
      footer={
        <p>
          Já tem conta?{' '}
          <Link to="/entrar" className={textLinkClass}>
            Entrar
          </Link>
        </p>
      }
    >
      {inviteToken ? (
        <FormAlert tone="info" title="Cadastro com convite">
          Seu link de convite será usado neste cadastro.
        </FormAlert>
      ) : null}
      <SignUpForm onSubmit={onSubmit} inviteToken={inviteToken} />
    </AuthLayout>
  );
}
