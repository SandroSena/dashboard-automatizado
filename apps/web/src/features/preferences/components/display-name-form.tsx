import { zodResolver } from '@hookform/resolvers/zod';
import { displayNameSchema, type MeResponse } from '@repo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { TextField } from '@/components/ui/text-field';
import { toast } from '@/components/ui/toast';
import { errorMessage } from '@/lib/api-client';
import { applyServerFieldErrors, fieldErrorMap } from '@/lib/form';
import { sessionKeys, updateMe } from '@/lib/session';

const NAME_MAX = displayNameSchema.maxLength ?? 60;

/**
 * Formulário do nome: o mesmo `displayNameSchema` do contrato, mas obrigatório aqui (no
 * `PATCH /api/me` ele é opcional porque o corpo também pode só dispensar a dica do painel).
 */
const displayNameFormSchema = z.object({ displayName: displayNameSchema });
type DisplayNameFormValues = z.infer<typeof displayNameFormSchema>;

const messages = fieldErrorMap<keyof DisplayNameFormValues>({
  displayName: (issue) =>
    issue.code === 'too_big'
      ? `Use no máximo ${NAME_MAX} caracteres.`
      : 'Diga como podemos te chamar, por exemplo “Laura”.',
});

/**
 * "Como podemos te chamar?" (PATCH /api/me). Atualização otimista do `/api/me` em cache — a
 * saudação e o cabeçalho mudam na hora — com rollback se o servidor recusar.
 */
export function DisplayNameForm({ me }: { me: MeResponse }) {
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<string | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm<DisplayNameFormValues>({
    resolver: zodResolver(displayNameFormSchema, { error: messages }),
    defaultValues: { displayName: me.displayName },
  });

  useEffect(() => {
    if (failure) alertRef.current?.focus();
  }, [failure]);

  const mutation = useMutation({
    mutationFn: (body: DisplayNameFormValues) => updateMe(body),
    onMutate: async (body) => {
      await queryClient.cancelQueries({ queryKey: sessionKeys.me });
      const previous = queryClient.getQueryData<MeResponse>(sessionKeys.me);
      if (previous) {
        queryClient.setQueryData<MeResponse>(sessionKeys.me, {
          ...previous,
          displayName: body.displayName,
        });
      }
      return { previous };
    },
    onError: (_error, _body, context) => {
      if (context?.previous) queryClient.setQueryData(sessionKeys.me, context.previous);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(sessionKeys.me, updated);
      reset({ displayName: updated.displayName });
      toast({ tone: 'success', title: 'Nome atualizado' });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: sessionKeys.me }),
  });

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      await mutation.mutateAsync({ displayName: values.displayName.trim() });
    } catch (error) {
      if (applyServerFieldErrors(error, setError, ['displayName'])) return;
      setFailure(errorMessage(error));
    }
  });

  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
      {failure ? (
        <FormAlert ref={alertRef} tabIndex={-1} tone="error" title="Não foi possível salvar">
          {failure}
        </FormAlert>
      ) : null}
      <div className="flex flex-col gap-3 tablet:flex-row tablet:items-start">
        <TextField
          label="Como podemos te chamar?"
          hint="Aparece na saudação e para o seu par no espaço do casal."
          autoComplete="nickname"
          maxLength={NAME_MAX}
          error={errors.displayName?.message}
          className="tablet:max-w-sm tablet:flex-1"
          {...register('displayName')}
        />
        <Button
          type="submit"
          size="lg"
          variant="secondary"
          loading={mutation.isPending}
          disabled={!isDirty}
          className="tablet:mt-6"
        >
          Salvar nome
        </Button>
      </div>
    </form>
  );
}
