import { zodResolver } from '@hookform/resolvers/zod';
import { createHouseholdBodySchema } from '@repo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createRoute, redirect, useNavigate } from '@tanstack/react-router';
import { ShieldCheck, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { authenticatedRoute } from '@/app/routes/authenticated-route';
import { PageTitle } from '@/components/layout/page-title';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { SectionBlock } from '@/components/ui/section-header';
import { TextField } from '@/components/ui/text-field';
import { toast } from '@/components/ui/toast';
import { errorMessage } from '@/lib/api-client';
import { applyServerFieldErrors, fieldErrorMap } from '@/lib/form';
import { hasHousehold, meQueryOptions, sessionKeys } from '@/lib/session';
import { createHousehold } from '../api/household';

type Values = z.input<typeof createHouseholdBodySchema>;

const messages = fieldErrorMap<keyof Values>({
  name: (issue) =>
    issue.code === 'too_big' ? 'Use no máximo 60 caracteres.' : 'Dê um nome, por exemplo “Casa”.',
});

/** Criar o casal (quem ainda não tem): depois, o espaço do casal mostra o convite. */
export function CreateCouplePage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [failure, setFailure] = useState<string | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(createHouseholdBodySchema, { error: messages }),
    defaultValues: { name: 'Casa' },
  });
  const create = useMutation({
    mutationFn: (name: string) => createHousehold(name),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: sessionKeys.me });
      toast({
        tone: 'success',
        title: 'Casal criado',
        description: 'Agora convide quem vai dividir com você.',
      });
      await navigate({ to: '/', search: { escopo: 'casal' }, replace: true });
    },
  });

  useEffect(() => {
    if (failure) alertRef.current?.focus();
  }, [failure]);

  const submit = handleSubmit(async ({ name }) => {
    setFailure(null);
    try {
      await create.mutateAsync(name.trim());
    } catch (error) {
      if (!applyServerFieldErrors(error, setError, ['name'])) setFailure(errorMessage(error));
    }
  });

  return (
    <>
      <title>Criar o casal · Finanças</title>
      <PageTitle
        overline="Espaço do casal"
        title="Dividam as despesas da casa"
        lead="No espaço do casal vocês lançam as despesas em comum, cada uma com quem pagou. Tudo é dividido meio a meio e o app mostra quem deve quanto para quem."
      />
      <div className="grid max-w-3xl gap-8">
        <SectionBlock
          title="Criar o casal"
          subtitle="Você convida a outra pessoa no passo seguinte"
        >
          <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
            {failure ? (
              <FormAlert ref={alertRef} tabIndex={-1} tone="error" title="Não foi possível criar">
                {failure}
              </FormAlert>
            ) : null}
            <TextField
              label="Nome do casal"
              hint="Aparece no convite. Dá para usar algo como “Casa” ou “Nós dois”."
              maxLength={60}
              error={errors.name?.message}
              className="tablet:max-w-sm"
              {...register('name')}
            />
            <Button
              type="submit"
              size="lg"
              icon={<Users aria-hidden="true" />}
              loading={create.isPending}
              className="self-start"
            >
              Criar o casal
            </Button>
          </form>
        </SectionBlock>
        <p className="flex items-start gap-2 text-body-sm text-text-subtle">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Seus lançamentos pessoais continuam só seus. Recebeu um convite? Abra o link que a outra
          pessoa enviou.
        </p>
      </div>
    </>
  );
}

export const createCoupleRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/casal',
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.query({ ...meQueryOptions, staleTime: 'static' });
    if (hasHousehold(me)) throw redirect({ to: '/', search: { escopo: 'casal' }, replace: true });
  },
  component: CreateCouplePage,
});
