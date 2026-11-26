import { zodResolver } from '@hookform/resolvers/zod';
import { displayNameSchema, passwordSchema, signUpBodySchema, type SignUpBody } from '@repo/shared';
import { Link } from '@tanstack/react-router';
import { Check, Circle } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { MorphButton } from '@/components/ui/morph-button';
import { FormAlert } from '@/components/ui/form-alert';
import { PasswordField, TextField } from '@/components/ui/text-field';
import { textLinkClass } from '@/components/ui/text-link';
import { applyServerFieldErrors, fieldErrorMap } from '@/lib/form';
import { cn } from '@/lib/utils';
import { AUTH_CODES, signUpAlert, type AuthAlert } from '../auth-errors';

/** Limites vindos do schema compartilhado (o mesmo que o servidor valida). */
const PASSWORD_MIN = passwordSchema.minLength ?? 10;
const PASSWORD_MAX = passwordSchema.maxLength ?? 128;
const NAME_MAX = displayNameSchema.maxLength ?? 60;

type SignUpValues = Omit<SignUpBody, 'inviteToken'>;
const FIELDS = ['name', 'email', 'password'] as const satisfies readonly (keyof SignUpValues)[];

export const signUpMessages = fieldErrorMap<keyof SignUpBody>({
  name: (issue) =>
    issue.code === 'too_big'
      ? `Use no máximo ${NAME_MAX} caracteres.`
      : 'Diga como podemos te chamar, por exemplo “Laura”.',
  email: () => 'Informe um e-mail válido, como nome@exemplo.com.',
  password: (issue) =>
    issue.code === 'too_big'
      ? `A senha pode ter no máximo ${PASSWORD_MAX} caracteres.`
      : `A senha precisa ter ao menos ${PASSWORD_MIN} caracteres.`,
  inviteToken: () => 'Convite inválido.',
});

/** Códigos do servidor que pertencem a um campo (Better Auth não manda `errors[]`). */
const CODE_TO_FIELD = {
  [AUTH_CODES.invalidDisplayName]: 'name',
  [AUTH_CODES.invalidEmail]: 'email',
  [AUTH_CODES.passwordTooShort]: 'password',
  [AUTH_CODES.passwordTooLong]: 'password',
  [AUTH_CODES.passwordTooCommon]: 'password',
} as const;

function Requirement({ met, children }: { met: boolean; children: ReactNode }) {
  return (
    <li className={cn('flex items-center gap-1.5', met ? 'text-text' : 'text-text-subtle')}>
      {met ? (
        <Check aria-hidden="true" className="size-4 shrink-0 text-positive" />
      ) : (
        <Circle aria-hidden="true" className="size-4 shrink-0" />
      )}
      <span>{children}</span>
      {met ? <span className="sr-only">(atendido)</span> : null}
    </li>
  );
}

export interface SignUpFormProps {
  /** Envia ao servidor; rejeita com `ApiError` em caso de falha. */
  onSubmit: (values: SignUpBody) => Promise<void>;
  /** Token do link de convite (`?convite=`), repassado ao cadastro. */
  inviteToken?: string;
}

/** Formulário "Criar conta": nome de exibição, e-mail e senha com dicas de requisito. */
export function SignUpForm({ onSubmit, inviteToken }: SignUpFormProps) {
  const [alert, setAlert] = useState<AuthAlert | null>(null);
  // "Pronto" só depois do sucesso real (o `catch` engole o erro: `isSubmitSuccessful` seria
  // verdadeiro também depois de uma senha errada). Com erro, o botão volta ao texto.
  const [done, setDone] = useState(false);
  const alertRef = useRef<HTMLDivElement>(null);
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm<SignUpValues>({
    resolver: zodResolver(signUpBodySchema.omit({ inviteToken: true }), { error: signUpMessages }),
    defaultValues: { name: '', email: '', password: '' },
  });
  const password = useWatch({ control, name: 'password' });

  // Resumo do erro recebe o foco (anunciado e no topo do formulário — padrão GOV.UK).
  useEffect(() => {
    if (alert) alertRef.current?.focus();
  }, [alert]);

  const submit = handleSubmit(async (values) => {
    setAlert(null);
    setDone(false);
    try {
      await onSubmit({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
        ...(inviteToken ? { inviteToken } : {}),
      });
      setDone(true);
    } catch (error) {
      if (applyServerFieldErrors(error, setError, FIELDS, CODE_TO_FIELD)) return;
      setAlert(signUpAlert(error));
    }
  });

  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
      {alert ? (
        <FormAlert ref={alertRef} tabIndex={-1} tone={alert.tone} title={alert.title}>
          {alert.body}
          {alert.suggestSignIn ? (
            <>
              {' '}
              <Link to="/entrar" className={textLinkClass}>
                Entrar
              </Link>
            </>
          ) : null}
        </FormAlert>
      ) : null}
      <TextField
        label="Como podemos te chamar?"
        hint="Aparece na saudação e para o seu par no espaço do casal."
        autoComplete="nickname"
        maxLength={NAME_MAX}
        error={errors.name?.message}
        {...register('name')}
      />
      <TextField
        label="E-mail"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        error={errors.email?.message}
        {...register('email')}
      />
      <PasswordField
        label="Senha"
        autoComplete="new-password"
        maxLength={PASSWORD_MAX}
        hint={
          <ul className="flex flex-col gap-1">
            <Requirement met={password.length >= PASSWORD_MIN}>
              Pelo menos {PASSWORD_MIN} caracteres
            </Requirement>
            <li className="pl-5.5">
              Uma frase fácil de lembrar funciona bem. Evite senhas comuns.
            </li>
          </ul>
        }
        error={errors.password?.message}
        {...register('password')}
      />
      <MorphButton
        type="submit"
        size="lg"
        state={isSubmitting ? 'loading' : done ? 'done' : 'idle'}
        labels={{ idle: 'Criar conta', loading: 'Criando conta', done: 'Pronto' }}
        className="w-full"
      />
    </form>
  );
}
