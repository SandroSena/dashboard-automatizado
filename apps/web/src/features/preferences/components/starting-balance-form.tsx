import { zodResolver } from '@hookform/resolvers/zod';
import {
  isoDateSchema,
  setStartingBalanceBodySchema,
  STARTING_BALANCE_MAX_ABS_CENTS,
  type StartingBalanceDto,
  type StartingBalanceResponse,
} from '@repo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Info } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { ChoiceGroup } from '@/components/ui/choice-group';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormAlert } from '@/components/ui/form-alert';
import { LoadError } from '@/components/ui/load-error';
import { Skeleton } from '@/components/ui/skeleton';
import { TextField } from '@/components/ui/text-field';
import { toast } from '@/components/ui/toast';
import {
  deleteStartingBalance,
  invalidateAfterStartingBalanceChange,
  setStartingBalance,
  startingBalanceKeys,
  startingBalanceQueryOptions,
} from '@/lib/api/balance-status';
import { errorMessage, fieldErrorsFromProblem } from '@/lib/api-client';
import { fieldErrorMap } from '@/lib/form';
import {
  civilDateOf,
  formatDateNumeric,
  formatMoney,
  formatMoneyInput,
  formatMonthTitle,
  parseCivilDate,
  parseMoneyInput,
} from '@/lib/format';

/** Valores do formulário (texto como digitado; o corpo da API é montado no envio). */
const formSchema = z
  .object({
    date: isoDateSchema,
    /** "Tinha dinheiro" | "Estava devendo": o sinal vem daqui, nunca digitado. */
    direction: z.enum(['had', 'owed']),
    amount: z.string(),
  })
  .superRefine((v, ctx) => {
    const cents = parseMoneyInput(v.amount);
    if (cents === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['amount'],
        message: 'Digite um valor, como 2.300,00.',
      });
    } else if (cents > STARTING_BALANCE_MAX_ABS_CENTS) {
      ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Use até R$ 100 milhões.' });
    }
    // O contrato aceita só até hoje (São Paulo); o servidor confere de novo (422).
    if (v.date > civilDateOf(new Date())) {
      ctx.addIssue({ code: 'custom', path: ['date'], message: 'Use hoje ou uma data passada.' });
    }
  });
type FormValues = z.input<typeof formSchema>;

const messages = fieldErrorMap<keyof FormValues>({
  date: () => 'Informe a data.',
  direction: () => 'Escolha se você tinha dinheiro ou estava devendo.',
  amount: () => 'Digite um valor, como 2.300,00.',
});

const valuesOf = (sb: StartingBalanceDto | null): FormValues =>
  sb
    ? {
        date: sb.date,
        direction: sb.amountCents < 0 ? 'owed' : 'had',
        amount: formatMoneyInput(Math.abs(sb.amountCents)),
      }
    : { date: '', direction: 'had', amount: '' };

/** "1º de março de 2026". */
function longDate(iso: string): string {
  const { day } = parseCivilDate(iso);
  return `${day === 1 ? '1º' : String(day)} de ${formatMonthTitle(iso)}`;
}

/** Frase de conferência (S2): repete em português o que vai ser usado. */
function Confirmation({ id, values }: { id: string; values: FormValues }) {
  const cents = parseMoneyInput(values.amount);
  const valid = isoDateSchema.safeParse(values.date).success && cents !== null;
  return (
    <p
      id={id}
      data-testid="starting-balance-confirmation"
      className="flex max-w-prose gap-2.5 border-l-(length:--size-rule-width) border-accent py-1 pl-3 text-body text-pretty text-text-subtle tabular-nums [&_strong]:font-semibold [&_strong]:text-text"
    >
      <Info aria-hidden="true" className="mt-0.5 size-(--size-icon-md) shrink-0 text-accent" />
      {valid ? (
        <span>
          Em <strong>{longDate(values.date)}</strong> você{' '}
          {values.direction === 'owed' ? 'devia' : 'tinha'} <strong>{formatMoney(cents)}</strong>. O
          saldo do Status financeiro parte daí e soma tudo o que você lançou <strong>depois</strong>{' '}
          desse dia.
        </span>
      ) : (
        <span>
          Escolha a data e o valor. Tudo o que você lançou depois desse dia é somado a partir daí.
        </span>
      )}
    </p>
  );
}

function Form({ initial }: { initial: StartingBalanceDto | null }) {
  const queryClient = useQueryClient();
  const confirmationId = useId();
  const [failure, setFailure] = useState<string | null>(null);
  /** Diálogo "Remover o ponto de partida?" (pedido do usuário: confirmar antes de remover). */
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const alertRef = useRef<HTMLDivElement>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema, { error: messages }),
    defaultValues: valuesOf(initial),
  });
  const values = useWatch({ control }) as FormValues;

  useEffect(() => {
    if (failure) alertRef.current?.focus();
  }, [failure]);

  /** Otimista: o ponto de partida em cache muda na hora; volta se o servidor recusar. */
  const optimistic = async (next: StartingBalanceResponse) => {
    await queryClient.cancelQueries({ queryKey: startingBalanceKeys.all });
    const previous = queryClient.getQueryData<StartingBalanceResponse>(startingBalanceKeys.all);
    queryClient.setQueryData(startingBalanceKeys.all, next);
    return { previous };
  };
  const rollback = (context: { previous: StartingBalanceResponse | undefined } | undefined) => {
    if (context?.previous) queryClient.setQueryData(startingBalanceKeys.all, context.previous);
  };

  const save = useMutation({
    mutationFn: setStartingBalance,
    onMutate: (body) =>
      optimistic({ startingBalance: { ...body, updatedAt: new Date().toISOString() } }),
    onError: (_e, _b, context) => {
      rollback(context);
    },
    onSuccess: (res) => {
      queryClient.setQueryData(startingBalanceKeys.all, res);
      reset(valuesOf(res.startingBalance));
      toast({ tone: 'success', title: 'Ponto de partida salvo' });
    },
    onSettled: () => invalidateAfterStartingBalanceChange(queryClient),
  });

  const remove = useMutation({
    mutationFn: deleteStartingBalance,
    onMutate: () => optimistic({ startingBalance: null }),
    onError: (error, _v, context) => {
      rollback(context);
      setFailure(errorMessage(error));
    },
    onSuccess: () => {
      reset(valuesOf(null));
    },
    onSettled: () => invalidateAfterStartingBalanceChange(queryClient),
  });

  const submit = handleSubmit(async (v) => {
    setFailure(null);
    const cents = parseMoneyInput(v.amount) ?? 0;
    try {
      const body = setStartingBalanceBodySchema.parse({
        date: v.date,
        amountCents: v.direction === 'owed' ? -cents : cents,
      });
      await save.mutateAsync(body);
    } catch (error) {
      if (error instanceof z.ZodError) {
        setFailure('Confira os campos e tente de novo.');
        return;
      }
      const fieldErrors = fieldErrorsFromProblem(error, ['date', 'amountCents'] as const);
      fieldErrors.forEach((e, i) => {
        setError(
          e.field === 'amountCents' ? 'amount' : 'date',
          { type: 'server', message: e.message },
          { shouldFocus: i === 0 },
        );
      });
      if (fieldErrors.length === 0) setFailure(errorMessage(error));
    }
  });

  /** Remove (depois de confirmado); o aviso ainda oferece "Desfazer" com o valor anterior. */
  const confirmRemove = () => {
    if (!initial) return;
    const previous = { date: initial.date, amountCents: initial.amountCents };
    setConfirmingRemove(false);
    remove.mutate(undefined, {
      onSuccess: () => {
        toast({
          tone: 'success',
          title: 'Ponto de partida removido',
          description: 'O saldo volta a começar em R$ 0,00 no seu primeiro lançamento.',
          action: {
            label: 'Desfazer',
            altText: 'Desfazer a remoção do ponto de partida',
            onClick: () => {
              save.mutate(previous);
            },
          },
        });
      },
    });
  };

  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
      {failure ? (
        <FormAlert ref={alertRef} tabIndex={-1} tone="error" title="Não foi possível salvar">
          {failure}
        </FormAlert>
      ) : null}
      <div className="grid gap-4 tablet:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] tablet:items-start">
        <TextField
          label="Data"
          type="date"
          max={civilDateOf(new Date())}
          error={errors.date?.message}
          {...register('date')}
        />
        <Controller
          control={control}
          name="direction"
          render={({ field }) => (
            <ChoiceGroup
              legend="Nesse dia você"
              options={[
                { value: 'had', label: 'Tinha dinheiro' },
                { value: 'owed', label: 'Estava devendo' },
              ]}
              value={field.value}
              onValueChange={field.onChange}
              inputRef={field.ref}
              error={errors.direction?.message}
              // Largura natural no tablet/computador: "Estava devendo" nunca é cortado.
              className="tablet:min-w-72"
            />
          )}
        />
        <TextField
          label="Valor"
          leading="R$"
          inputMode="decimal"
          // Teclado do celular: a tecla de envio diz "OK" (Enter salva o formulário).
          enterKeyHint="done"
          autoComplete="off"
          placeholder="0,00"
          hint="Sempre positivo."
          error={errors.amount?.message}
          {...register('amount')}
        />
      </div>
      <Confirmation id={confirmationId} values={values} />
      <div className="flex flex-col-reverse gap-3 tablet:flex-row tablet:items-center tablet:justify-between">
        {initial ? (
          <Button
            variant="ghost"
            loading={remove.isPending}
            disabled={save.isPending}
            onClick={() => {
              setFailure(null);
              setConfirmingRemove(true);
            }}
            className="self-start"
          >
            Remover ponto de partida
          </Button>
        ) : (
          <span />
        )}
        <Button
          type="submit"
          size="lg"
          loading={save.isPending}
          disabled={remove.isPending}
          aria-describedby={confirmationId}
          className="self-start tablet:self-auto"
        >
          Salvar
        </Button>
      </div>
      {initial ? (
        <ConfirmDialog
          open={confirmingRemove}
          onOpenChange={setConfirmingRemove}
          title="Remover o ponto de partida?"
          description={
            <>
              Remover o ponto de partida de{' '}
              <strong className="font-semibold text-text tabular-nums">
                {formatDateNumeric(initial.date, true)}
              </strong>{' '}
              ({initial.amountCents < 0 ? 'devia' : 'tinha'}{' '}
              <strong className="font-semibold text-text tabular-nums">
                {formatMoney(Math.abs(initial.amountCents))}
              </strong>
              )? Os números do Status financeiro voltam a contar desde o primeiro lançamento.
            </>
          }
          confirmLabel="Remover ponto de partida"
          onConfirm={confirmRemove}
          loading={remove.isPending}
        />
      ) : null}
    </form>
  );
}

/**
 * "Ponto de partida do saldo" (Preferências, opção S2): data + "Tinha dinheiro | Estava devendo"
 * + valor sempre positivo e a frase de conferência. Opcional; sem ele o Status financeiro começa
 * em R$ 0,00 no primeiro lançamento.
 */
export function StartingBalanceForm() {
  const query = useQuery(startingBalanceQueryOptions);
  if (query.isPending) {
    return (
      <div role="status" className="flex flex-col gap-3">
        <span className="sr-only">Carregando o ponto de partida…</span>
        <div className="grid gap-4 tablet:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="flex flex-col gap-1.5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-10 w-full" />
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (query.isError) {
    return (
      <LoadError
        message="Não foi possível carregar o ponto de partida."
        detail={errorMessage(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  }
  return <Form initial={query.data.startingBalance} />;
}
