import { zodResolver } from '@hookform/resolvers/zod';
import { signInBodySchema, type SignInBody } from '@repo/shared';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { PasswordField, TextField } from '@/components/ui/text-field';
import { fieldErrorMap } from '@/lib/form';
import { signInAlert, type AuthAlert } from '../auth-errors';

export const signInMessages = fieldErrorMap<keyof SignInBody>({
  email: () => 'Informe um e-mail válido, como nome@exemplo.com.',
  password: () => 'Informe sua senha.',
  rememberMe: () => 'Valor inválido.',
});

export interface SignInFormProps {
  /** Envia ao servidor; rejeita com `ApiError` em caso de falha. */
  onSubmit: (values: SignInBody) => Promise<void>;
  defaultEmail?: string;
}

/** Formulário "Entrar": e-mail + senha, erro geral genérico, rate limit e estado de envio. */
export function SignInForm({ onSubmit, defaultEmail = '' }: SignInFormProps) {
  const [alert, setAlert] = useState<AuthAlert | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const {
    register,
    handleSubmit,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<SignInBody>({
    resolver: zodResolver(signInBodySchema, { error: signInMessages }),
    defaultValues: { email: defaultEmail, password: '' },
  });

  // Resumo do erro recebe o foco (anunciado e no topo do formulário — padrão GOV.UK).
  useEffect(() => {
    if (alert) alertRef.current?.focus();
  }, [alert]);

  const submit = handleSubmit(async (values) => {
    setAlert(null);
    try {
      await onSubmit({ email: values.email.trim(), password: values.password });
    } catch (error) {
      setAlert(signInAlert(error));
      resetField('password');
    }
  });

  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
      {alert ? (
        <FormAlert ref={alertRef} tabIndex={-1} tone={alert.tone} title={alert.title}>
          {alert.body}
        </FormAlert>
      ) : null}
      <TextField
        label="E-mail"
        type="email"
        inputMode="email"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        error={errors.email?.message}
        {...register('email')}
      />
      <PasswordField
        label="Senha"
        autoComplete="current-password"
        error={errors.password?.message}
        {...register('password')}
      />
      <Button
        type="submit"
        size="lg"
        loading={isSubmitting}
        className="w-full tablet:w-auto tablet:self-start"
      >
        {isSubmitting ? 'Entrando…' : 'Entrar'}
      </Button>
    </form>
  );
}
