import { zodResolver } from '@hookform/resolvers/zod';
import { createSettlementBodySchema, isoDateSchema, type SettlementDto } from '@repo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { ChoiceGroup } from '@/components/ui/choice-group';
import { FormAlert } from '@/components/ui/form-alert';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { TextField } from '@/components/ui/text-field';
import { toast } from '@/components/ui/toast';
import { queryRoots } from '@/lib/api/keys';
import { errorMessage, fieldErrorsFromProblem } from '@/lib/api-client';
import { fieldErrorMap } from '@/lib/form';
import { formatMoney, formatMoneyInput, parseMoneyInput } from '@/lib/format';
import { memberName, type MemberLike } from '@/lib/members';
import { householdKeys, registerSettlement } from '../api/household';

const formSchema = z
  .object({
    fromUserId: z.string().min(1),
    amount: z.string(),
    settledOn: isoDateSchema,
    note: z.string().trim().max(200),
  })
  .superRefine((v, ctx) => {
    const cents = parseMoneyInput(v.amount);
    if (cents === null || cents <= 0) {
      ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Digite um valor, como 612,35.' });
    }
  });
type Values = z.input<typeof formSchema>;

const messages = fieldErrorMap<keyof Values>({
  fromUserId: () => 'Diga quem pagou o acerto.',
  amount: () => 'Digite um valor, como 612,35.',
  settledOn: () => 'Informe a data.',
  note: () => 'Use no máximo 200 caracteres.',
});

export interface SettleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  householdId: string;
  /** Membros **ativos** (acerto só entre eles). */
  members: readonly MemberLike[];
  /** Sugestão: quem deve paga o valor do saldo. */
  suggestion?: { fromUserId: string; amountCents: number };
  today: string;
}

/**
 * Registrar acerto: transferência entre membros que abate o saldo (não é gasto). Otimista na
 * lista de acertos; o saldo é buscado de novo (cálculo do servidor).
 */
export function SettleDialog(props: SettleDialogProps) {
  return (
    <ResponsiveDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="Registrar acerto"
      description="Uma transferência entre vocês para zerar o saldo. Não conta como gasto."
    >
      {/* Montado a cada abertura: começa com a sugestão atual (valor do saldo e quem deve). */}
      {props.open ? <SettleForm {...props} /> : null}
    </ResponsiveDialog>
  );
}

function SettleForm({ onOpenChange, householdId, members, suggestion, today }: SettleDialogProps) {
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<string | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const defaultFrom = suggestion?.fromUserId ?? members.find((m) => m.isCurrentUser)?.userId ?? '';

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(formSchema, { error: messages }),
    defaultValues: {
      fromUserId: defaultFrom,
      amount: suggestion ? formatMoneyInput(suggestion.amountCents) : '',
      settledOn: today,
      note: '',
    },
  });

  useEffect(() => {
    if (failure) alertRef.current?.focus();
  }, [failure]);

  const mutation = useMutation({
    mutationFn: (body: z.output<typeof createSettlementBodySchema>) =>
      registerSettlement(householdId, body),
    onMutate: async (body) => {
      await queryClient.cancelQueries({ queryKey: householdKeys.settlements(householdId) });
      const previous = queryClient.getQueryData<SettlementDto[]>(
        householdKeys.settlements(householdId),
      );
      if (previous) {
        const optimistic: SettlementDto = {
          id: `otimista-${String(Date.now())}`,
          householdId,
          fromUserId: body.fromUserId,
          toUserId: body.toUserId,
          amountCents: body.amountCents,
          settledOn: body.settledOn,
          note: body.note ?? null,
          createdByUserId: members.find((m) => m.isCurrentUser)?.userId ?? body.fromUserId,
        };
        queryClient.setQueryData(householdKeys.settlements(householdId), [optimistic, ...previous]);
      }
      return { previous };
    },
    onError: (_e, _b, context) => {
      if (context?.previous)
        queryClient.setQueryData(householdKeys.settlements(householdId), context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryRoots.household }),
  });

  const fromUserId = useWatch({ control, name: 'fromUserId' });
  const to = members.find((m) => m.userId !== fromUserId);

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    if (!to) {
      setFailure('O acerto precisa de duas pessoas no casal.');
      return;
    }
    const amountCents = parseMoneyInput(values.amount) ?? 0;
    try {
      const body = createSettlementBodySchema.parse({
        fromUserId: values.fromUserId,
        toUserId: to.userId,
        amountCents,
        settledOn: values.settledOn,
        ...(values.note.trim() ? { note: values.note.trim() } : {}),
      });
      await mutation.mutateAsync(body);
      onOpenChange(false);
      toast({
        tone: 'success',
        title: 'Acerto registrado',
        description: `${memberName(members.find((m) => m.userId === values.fromUserId))} → ${memberName(to)} · ${formatMoney(amountCents)}`,
      });
    } catch (error) {
      const fields = fieldErrorsFromProblem(error, [
        'amountCents',
        'settledOn',
        'note',
        'fromUserId',
      ] as const);
      fields.forEach((f, i) => {
        const name: keyof Values = f.field === 'amountCents' ? 'amount' : f.field;
        setError(name, { type: 'server', message: f.message }, { shouldFocus: i === 0 });
      });
      if (fields.length === 0) setFailure(errorMessage(error));
    }
  });

  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
      {failure ? (
        <FormAlert ref={alertRef} tabIndex={-1} tone="error" title="Não foi possível registrar">
          {failure}
        </FormAlert>
      ) : null}
      <Controller
        control={control}
        name="fromUserId"
        render={({ field }) => (
          <ChoiceGroup
            legend="Quem pagou o acerto"
            options={members.map((m) => ({ value: m.userId, label: memberName(m) }))}
            value={field.value}
            onValueChange={field.onChange}
            hint={to ? `Quem recebe: ${memberName(to)}.` : undefined}
            error={errors.fromUserId?.message}
          />
        )}
      />
      <div className="grid gap-4 tablet:grid-cols-2">
        <TextField
          label="Valor"
          leading="R$"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          error={errors.amount?.message}
          {...register('amount')}
        />
        <TextField
          label="Data"
          type="date"
          error={errors.settledOn?.message}
          {...register('settledOn')}
        />
      </div>
      <TextField
        label="Observação (opcional)"
        placeholder="Ex.: Pix de novembro"
        maxLength={200}
        error={errors.note?.message}
        {...register('note')}
      />
      <div className="flex flex-col-reverse gap-2 tablet:flex-row tablet:justify-end">
        <Button
          variant="secondary"
          size="lg"
          onClick={() => {
            onOpenChange(false);
          }}
        >
          Cancelar
        </Button>
        <Button type="submit" size="lg" loading={isSubmitting}>
          Registrar acerto
        </Button>
      </div>
    </form>
  );
}
