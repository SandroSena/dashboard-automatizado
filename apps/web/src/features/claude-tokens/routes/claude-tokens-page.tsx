import { zodResolver } from '@hookform/resolvers/zod';
import { createTokenBodySchema, type CreateTokenBody, type PersonalTokenDto } from '@repo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createLazyRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, KeyRound, RotateCw, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { PageTitle } from '@/components/layout/page-title';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChoiceGroup } from '@/components/ui/choice-group';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CopyField } from '@/components/ui/copy-field';
import { FormAlert } from '@/components/ui/form-alert';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { SectionBlock } from '@/components/ui/section-header';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { TextField } from '@/components/ui/text-field';
import { textLinkClass } from '@/components/ui/text-link';
import { toast } from '@/components/ui/toast';
import { queryRoots } from '@/lib/api/keys';
import { createToken, revokeToken, tokensQueryOptions } from '@/lib/api/tokens';
import { errorMessage, fieldErrorsFromProblem } from '@/lib/api-client';
import { useNow } from '@/hooks/use-now';
import { fieldErrorMap } from '@/lib/form';
import { ACCESS_HINT, ACCESS_LABEL } from '@/lib/labels';
import { ClaudeConnections, mcpUrl } from '../components/claude-connections';
import { civilDateOf, formatDateLong } from '@/lib/format';

const formSchema = z.object({
  name: z.string().trim().min(1).max(60),
  access: z.enum(['write', 'read']),
  expires: z.enum(['30', '90', '365', 'nunca']),
});
type Values = z.input<typeof formSchema>;

const messages = fieldErrorMap<keyof Values>({
  name: (issue) =>
    issue.code === 'too_big'
      ? 'Use no máximo 60 caracteres.'
      : 'Dê um nome, como “Claude Code no notebook”.',
  access: () => 'Escolha a permissão.',
  expires: () => 'Escolha a validade.',
});

const EXPIRES_OPTIONS = [
  { value: '30', label: '30 dias' },
  { value: '90', label: '90 dias' },
  { value: '365', label: '1 ano' },
  { value: 'nunca', label: 'Sem validade (revogue quando quiser)' },
] as const;

const day = (iso: string) => formatDateLong(civilDateOf(new Date(iso)));

function CreatedToken({
  token,
  onClose,
}: {
  token: { name: string; token: string; scopes: string[] } | null;
  onClose: () => void;
}) {
  const command = token
    ? `claude mcp add --transport http financas ${mcpUrl()} --header "Authorization: Bearer ${token.token}"`
    : '';
  return (
    <ResponsiveDialog
      open={token !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title="Token criado"
      description="Copie agora: por segurança, ele não aparece de novo."
      size="lg"
    >
      {token ? (
        <div className="flex flex-col gap-4">
          <FormAlert tone="warning" title="Guarde como uma senha">
            Quem tiver este token{' '}
            {token.scopes.includes('write') ? 'consegue ver e lançar' : 'consegue ver'} seus
            lançamentos e os do casal. Se vazar, revogue aqui.
          </FormAlert>
          <CopyField label={`Token “${token.name}”`} value={token.token} mono />
          <CopyField
            label="Comando para o Claude Code"
            value={command}
            mono
            hint="Cole no terminal. Depois, no Claude Code, peça por exemplo: “gastei 45 no iFood ontem”."
          />
          <Button size="lg" onClick={onClose} className="self-end">
            Já copiei
          </Button>
        </div>
      ) : null}
    </ResponsiveDialog>
  );
}

function TokenRow({
  t,
  onRevoke,
}: {
  t: PersonalTokenDto;
  onRevoke: (t: PersonalTokenDto) => void;
}) {
  return (
    <li className="flex flex-col gap-2 py-3 hairline-b tablet:flex-row tablet:items-center">
      <KeyRound
        aria-hidden="true"
        className="hidden size-5 shrink-0 text-text-subtle tablet:block"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="truncate text-body font-medium text-text">{t.name}</span>
          <Badge tone={t.scopes.includes('write') ? 'accent' : 'neutral'}>
            {t.scopes.includes('write') ? ACCESS_LABEL.write : ACCESS_LABEL.read}
          </Badge>
        </span>
        <span className="font-mono text-body-sm text-text-subtle">{t.prefix}…</span>
        <span className="text-body-sm text-text-subtle">
          Criado em {day(t.createdAt)} ·{' '}
          {t.lastUsedAt ? `último uso em ${day(t.lastUsedAt)}` : 'ainda não usado'} ·{' '}
          {t.expiresAt ? `vale até ${day(t.expiresAt)}` : 'sem validade'}
        </span>
      </div>
      <Button
        variant="secondary"
        size="sm"
        aria-label={`Revogar ${t.name}`}
        className="self-start tablet:self-center"
        onClick={() => {
          onRevoke(t);
        }}
      >
        Revogar
      </Button>
    </li>
  );
}

/** Tokens do Claude: criar (mostrado uma vez, com copiar e instrução), listar e revogar. */
export function ClaudeTokensPage() {
  const queryClient = useQueryClient();
  const list = useQuery(tokensQueryOptions);
  const [created, setCreated] = useState<{ name: string; token: string; scopes: string[] } | null>(
    null,
  );
  const [revoking, setRevoking] = useState<PersonalTokenDto | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const now = useNow().getTime();
  const active = (list.data ?? []).filter(
    (t) => !t.revokedAt && (!t.expiresAt || Date.parse(t.expiresAt) > now),
  );
  const inactive = (list.data ?? []).filter((t) => !active.includes(t));

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(formSchema, { error: messages }),
    defaultValues: { name: 'Claude Code', access: 'write', expires: '365' },
  });

  useEffect(() => {
    if (failure) alertRef.current?.focus();
  }, [failure]);

  const revoke = useMutation({
    mutationFn: (t: PersonalTokenDto) => revokeToken(t.id),
    onMutate: async (t) => {
      await queryClient.cancelQueries({ queryKey: queryRoots.tokens });
      const previous = queryClient.getQueryData<PersonalTokenDto[]>(queryRoots.tokens);
      queryClient.setQueryData<PersonalTokenDto[]>(queryRoots.tokens, (l) =>
        l?.map((x) => (x.id === t.id ? { ...x, revokedAt: new Date().toISOString() } : x)),
      );
      return { previous };
    },
    onError: (e, _t, context) => {
      queryClient.setQueryData(queryRoots.tokens, context?.previous);
      toast({ tone: 'error', title: 'Não foi possível revogar', description: errorMessage(e) });
    },
    onSuccess: (_v, t) => {
      toast({
        tone: 'success',
        title: 'Token revogado',
        description: `${t.name} não funciona mais.`,
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryRoots.tokens }),
  });

  const submit = handleSubmit(async (v) => {
    setFailure(null);
    const body: CreateTokenBody = createTokenBodySchema.parse({
      name: v.name.trim(),
      scopes: v.access === 'write' ? ['read', 'write'] : ['read'],
      ...(v.expires === 'nunca' ? {} : { expiresInDays: Number(v.expires) }),
    });
    try {
      const res = await createToken(body);
      setCreated({ name: res.name, token: res.token, scopes: res.scopes });
      reset();
      await queryClient.invalidateQueries({ queryKey: queryRoots.tokens });
    } catch (error) {
      const fields = fieldErrorsFromProblem(error, ['name'] as const);
      fields.forEach((f) => {
        setError(f.field, { type: 'server', message: f.message }, { shouldFocus: true });
      });
      if (fields.length === 0) setFailure(errorMessage(error));
    }
  });

  return (
    <>
      <title>Claude · Finanças</title>
      <div>
        <Link
          to="/preferencias"
          className={`${textLinkClass} inline-flex items-center gap-1 text-body-sm`}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Preferências
        </Link>
      </div>
      <PageTitle
        overline="Preferências · Claude"
        title="Claude"
        lead="Conecte o Claude para lançar e consultar por conversa, com frases como “gastei 45 no iFood ontem”. O jeito mais simples é o conector (login com a sua conta); tokens servem para programas que não fazem login."
      />

      <ClaudeConnections />

      <h2 className="sr-only">Tokens do Claude</h2>
      <div className="grid gap-8 desktop:grid-cols-2 desktop:gap-12">
        <SectionBlock title="Criar token" subtitle="O token aparece uma única vez">
          <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
            {failure ? (
              <FormAlert ref={alertRef} tabIndex={-1} tone="error" title="Não foi possível criar">
                {failure}
              </FormAlert>
            ) : null}
            <TextField
              label="Nome"
              hint="Para reconhecer depois: onde ele vai ser usado."
              maxLength={60}
              error={errors.name?.message}
              {...register('name')}
            />
            <Controller
              control={control}
              name="access"
              render={({ field }) => (
                <ChoiceGroup
                  legend="Permissão"
                  variant="cards"
                  options={[
                    {
                      value: 'write',
                      label: ACCESS_LABEL.write,
                      hint: ACCESS_HINT.write,
                    },
                    {
                      value: 'read',
                      label: ACCESS_LABEL.read,
                      hint: ACCESS_HINT.read,
                    },
                  ]}
                  value={field.value}
                  onValueChange={field.onChange}
                />
              )}
            />
            <Controller
              control={control}
              name="expires"
              render={({ field }) => (
                <Select
                  label="Validade"
                  size="lg"
                  options={EXPIRES_OPTIONS}
                  value={field.value}
                  onValueChange={field.onChange}
                />
              )}
            />
            <Button type="submit" size="lg" loading={isSubmitting} className="self-start">
              Criar token
            </Button>
          </form>
        </SectionBlock>

        <SectionBlock
          title="Tokens do Claude"
          subtitle={
            list.data
              ? active.length === 0
                ? 'Nenhum ativo'
                : active.length === 1
                  ? '1 ativo'
                  : `${String(active.length)} ativos`
              : undefined
          }
        >
          {list.isPending ? (
            <div role="status" className="flex flex-col gap-3">
              <span className="sr-only">Carregando tokens…</span>
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : list.isError ? (
            <div className="flex flex-col items-start gap-3">
              <FormAlert tone="error" title="Não foi possível carregar os tokens">
                {errorMessage(list.error)}
              </FormAlert>
              <Button
                variant="secondary"
                icon={<RotateCw aria-hidden="true" />}
                onClick={() => void list.refetch()}
              >
                Tentar de novo
              </Button>
            </div>
          ) : active.length === 0 ? (
            <p className="text-body text-text-subtle">
              Nenhum token ativo. Crie um ao lado para conectar o Claude.
            </p>
          ) : (
            <ul>
              {active.map((t) => (
                <TokenRow key={t.id} t={t} onRevoke={setRevoking} />
              ))}
            </ul>
          )}
          {inactive.length > 0 ? (
            <details className="text-body-sm text-text-subtle">
              <summary className="focus-ring cursor-pointer rounded-sm">
                {inactive.length === 1
                  ? '1 revogado ou vencido'
                  : `${String(inactive.length)} revogados ou vencidos`}
              </summary>
              <ul className="mt-2 flex flex-col gap-1">
                {inactive.map((t) => (
                  <li key={t.id}>
                    {t.name} · <span className="font-mono">{t.prefix}…</span> ·{' '}
                    {t.revokedAt
                      ? `revogado em ${day(t.revokedAt)}`
                      : `venceu em ${day(t.expiresAt ?? t.createdAt)}`}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <p className="flex items-start gap-2 text-body-sm text-text-subtle">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            Nunca cole o token em conversas ou e-mails. O Finanças nunca pede seu token.
          </p>
        </SectionBlock>
      </div>

      <CreatedToken
        token={created}
        onClose={() => {
          setCreated(null);
        }}
      />
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(o) => {
          if (!o) setRevoking(null);
        }}
        title={`Revogar “${revoking?.name ?? ''}”?`}
        description="O Claude que usa este token para de funcionar na hora. Não dá para desfazer; crie outro se precisar."
        confirmLabel="Revogar token"
        onConfirm={() => {
          if (revoking) revoke.mutate(revoking);
          setRevoking(null);
        }}
      />
    </>
  );
}

export const Route = createLazyRoute('/_autenticado/preferencias/claude')({
  component: ClaudeTokensPage,
});
