import { zodResolver } from '@hookform/resolvers/zod';
import {
  bankSchema,
  createRecurringBodySchema,
  dayOfMonthSchema,
  descriptionSchema,
  isoDateSchema,
  paymentMethodSchema,
  transactionTypeSchema,
  updateRecurringBodySchema,
  type CreateRecurringBody,
  type MeResponse,
  type RecurringDto,
  type UpdateRecurringBody,
} from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { Ban } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { ChoiceGroup } from '@/components/ui/choice-group';
import { FormAlert } from '@/components/ui/form-alert';
import { Select } from '@/components/ui/select';
import { TextField } from '@/components/ui/text-field';
import { categoriesOfKind, categoriesQueryOptions } from '@/lib/api/categories';
import { RECURRING_CONFLICT_MESSAGE } from '@/lib/api/recurring';
import { errorMessage, fieldErrorsFromProblem, isApiError } from '@/lib/api-client';
import { activeHousehold, contextFor } from '@/lib/finance-context';
import { fieldErrorMap } from '@/lib/form';
import { formatDateNumeric, formatMoneyInput, parseMoneyInput } from '@/lib/format';
import { BANK_LABEL, BANKS, PAYMENT_METHOD_LABEL, PAYMENT_METHODS } from '@/lib/labels';
import { findMember, memberDotClass, memberName, memberOrder } from '@/lib/members';
import { cn } from '@/lib/utils';
import type { RecurringDraft } from '@/stores/recurring-draft-store';
import { doneText, listText } from '@/lib/recurring-text';
import { previewBody, useRecurringPreview } from '../api/use-recurring-preview';

const NO_PAYMENT = 'nao-informado';

/** Valores do formulário (texto como digitado; o corpo da API é montado no envio). */
const formSchema = z
  .object({
    scope: z.enum(['personal', 'couple']),
    /** Receita recorrente só no pessoal (o casal só tem despesas). */
    type: transactionTypeSchema,
    description: descriptionSchema,
    amount: z.string(),
    categoryId: z.uuid(),
    paymentMethod: z.union([paymentMethodSchema, z.literal(NO_PAYMENT)]),
    /** Banco: só no pessoal (obrigatório); `''` = nenhum escolhido ainda. */
    bank: z.union([bankSchema, z.literal('')]),
    dayOfMonth: z.string(),
    startsOn: isoDateSchema,
  })
  .superRefine((v, ctx) => {
    const cents = parseMoneyInput(v.amount);
    if (cents === null || cents <= 0) {
      ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Informe o valor.' });
    }
    if (v.scope === 'couple' && v.type !== 'expense') {
      ctx.addIssue({
        code: 'custom',
        path: ['type'],
        message: 'No casal, recorrente é só despesa.',
      });
    }
    if (v.scope === 'personal' && !v.bank) {
      ctx.addIssue({ code: 'custom', path: ['bank'], message: 'Escolha o banco.' });
    }
    const day = v.dayOfMonth.trim() === '' ? Number.NaN : Number(v.dayOfMonth);
    if (!dayOfMonthSchema.safeParse(day).success) {
      ctx.addIssue({ code: 'custom', path: ['dayOfMonth'], message: 'Escolha um dia de 1 a 31.' });
    }
  });

export type RecurringFormValues = z.input<typeof formSchema>;
type Field = keyof RecurringFormValues;

const messages = fieldErrorMap<Field>({
  scope: () => 'Escolha Pessoal ou Casal.',
  type: () => 'Escolha Despesa ou Receita.',
  description: (issue) =>
    issue.code === 'too_big'
      ? 'Use no máximo 200 caracteres.'
      : 'Descreva o recorrente, por exemplo “Netflix”.',
  amount: () => 'Informe o valor.',
  categoryId: () => 'Escolha uma categoria.',
  paymentMethod: () => 'Escolha a forma de pagamento.',
  bank: () => 'Escolha o banco.',
  dayOfMonth: () => 'Escolha um dia de 1 a 31.',
  startsOn: () => 'Informe a data de início.',
});

/** Campos do contrato que podem voltar com erro do servidor. */
const SERVER_FIELDS = [
  'type',
  'description',
  'amountCents',
  'categoryId',
  'paymentMethod',
  'bank',
  'dayOfMonth',
  'startsOn',
  'context',
  'householdId',
] as const;

/** Envio já no formato do contrato (validado com os schemas de `@repo/shared`). */
export type RecurringSubmit =
  | { kind: 'create'; body: CreateRecurringBody }
  | { kind: 'update'; id: string; body: UpdateRecurringBody };

export interface RecurringFormProps {
  me: MeResponse;
  /** Dia civil de hoje (São Paulo) — padrão de "Começa em". */
  today: string;
  /** Editar um recorrente ativo (sem trocar de lugar). */
  initial?: RecurringDto;
  defaultScope?: 'personal' | 'couple';
  /** Rascunho vindo do "Lançar" ("Criar como recorrente"). */
  draft?: RecurringDraft | null;
  /** Envia; lança `ApiError` em caso de falha (o formulário mapeia erros de campo). */
  onSubmit: (submit: RecurringSubmit) => Promise<void>;
  /** "Cancelar" (criar) / "Fechar" (editar). */
  onClose: () => void;
  /** Editar: abre a confirmação "Cancelar o recorrente…?". */
  onCancelRecurring?: () => void;
}

function initialValues(props: RecurringFormProps): RecurringFormValues {
  const { me, today, initial, draft, defaultScope = 'personal' } = props;
  const household = activeHousehold(me);
  const wanted = initial
    ? initial.context === 'household'
      ? 'couple'
      : 'personal'
    : (draft?.scope ?? defaultScope);
  const scope = wanted === 'couple' && household ? 'couple' : 'personal';
  if (initial) {
    return {
      scope,
      type: initial.type,
      description: initial.description,
      amount: formatMoneyInput(initial.amountCents),
      categoryId: initial.category.id,
      paymentMethod: initial.paymentMethod ?? NO_PAYMENT,
      bank: initial.bank ?? '',
      dayOfMonth: String(initial.dayOfMonth),
      startsOn: initial.startsOn,
    };
  }
  return {
    scope,
    type: scope === 'personal' ? (draft?.type ?? 'expense') : 'expense',
    description: draft?.description ?? '',
    amount: draft?.amount ?? '',
    categoryId: draft?.categoryId ?? '',
    paymentMethod: draft?.paymentMethod ?? NO_PAYMENT,
    bank: scope === 'personal' ? (draft?.bank ?? '') : '',
    dayOfMonth: draft?.dayOfMonth ? String(draft.dayOfMonth) : '',
    startsOn: today,
  };
}

/** Campo só de leitura no mesmo ritmo dos outros (rótulo, valor, dica). */
function ReadOnlyField({
  label,
  children,
  hint,
  className,
}: {
  label: string;
  children: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <p className="text-label text-text">{label}</p>
      <p className="flex min-h-(--size-control-lg) items-center gap-2 text-body font-semibold text-text">
        {children}
      </p>
      {hint ? <p className="text-body-sm text-text-subtle">{hint}</p> : null}
    </div>
  );
}

/**
 * Criar/editar recorrente (opção aprovada): o formulário de lançar sem "Parcelas", com o aviso de
 * que só entra valor fixo. "Tipo" (Despesa | Receita) só no pessoal — receita recorrente só no
 * pessoal (revisão 2026-12-01 do ADR 0027) — e só de leitura na edição (o tipo não muda). Banco
 * só no pessoal; no casal, "Quem paga" é quem criou (só leitura). Datas da prévia e "vale a partir de" vêm da API (`nextOccurrences`,
 * `nextOccurrenceOn`); o front só as escreve.
 */
export function RecurringForm(props: RecurringFormProps) {
  const { me, today, initial, onSubmit, onClose, onCancelRecurring } = props;
  const editing = initial !== undefined;
  const household = activeHousehold(me);
  const [failure, setFailure] = useState<string | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    getValues,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<RecurringFormValues>({
    resolver: zodResolver(formSchema, { error: messages }),
    defaultValues: initialValues(props),
  });

  const scope = useWatch({ control, name: 'scope' });
  const type = useWatch({ control, name: 'type' });
  const income = type === 'income';
  const ctx = contextFor(me, scope);
  const categories = useQuery(categoriesQueryOptions(ctx));
  const options: { id: string; name: string }[] = categoriesOfKind(categories.data ?? [], type);
  // Editando com categoria arquivada: ela continua na lista para não sumir do recorrente.
  if (initial && !options.some((c) => c.id === initial.category.id)) {
    options.push({ id: initial.category.id, name: initial.category.name });
  }

  // Trocou de lugar ou de tipo: a categoria escolhida pode não existir na nova lista.
  useEffect(() => {
    if (!categories.data) return;
    const current = getValues('categoryId');
    if (current && !options.some((c) => c.id === current)) setValue('categoryId', '');
  }, [categories.data, options, getValues, setValue]);

  useEffect(() => {
    if (failure) alertRef.current?.focus();
  }, [failure]);

  const [amount, description, categoryId, paymentMethod, bank, dayOfMonth, startsOn] = useWatch({
    control,
    name: [
      'amount',
      'description',
      'categoryId',
      'paymentMethod',
      'bank',
      'dayOfMonth',
      'startsOn',
    ],
  });
  const day = Number(dayOfMonth);
  const lateDay = Number.isInteger(day) && day >= 29 && day <= 31;
  const canEditStart = !initial || initial.lastOccurrenceOn === null;

  // Editar: o que mudou (para a frase "vale a partir do próximo lançamento").
  const amountChanged =
    initial !== undefined && parseMoneyInput(amount) !== null
      ? parseMoneyInput(amount) !== initial.amountCents
      : false;
  const scheduleChanged =
    initial !== undefined &&
    (day !== initial.dayOfMonth || (canEditStart && startsOn !== initial.startsOn));
  // Prévia das datas (API): no criar, sempre que o dia é válido; no editar, quando dia/início mudam.
  const preview = useRecurringPreview(
    !initial
      ? previewBody({ dayOfMonth, startsOn })
      : scheduleChanged
        ? previewBody({
            dayOfMonth,
            startsOn,
            edit: {
              recurringId: initial.id,
              dayChanged: day !== initial.dayOfMonth,
              startChanged: canEditStart && startsOn !== initial.startsOn,
            },
          })
        : null,
  );
  const dayValid = previewBody({ dayOfMonth, startsOn }) !== null;
  const previewText = preview ? (
    <p>
      {preview.generatesOnSave
        ? editing
          ? 'O deste mês sai assim que salvar. '
          : 'O primeiro sai hoje, assim que criar. '
        : startsOn < today
          ? `O primeiro lançamento será em ${formatDateNumeric(preview.firstOccurrenceOn, true)}. `
          : ''}
      Próximos lançamentos:{' '}
      {listText(preview.nextOccurrences.map((d) => formatDateNumeric(d, true)))}.
      {scope === 'couple' ? ' Cada um divide meio a meio.' : ''}
    </p>
  ) : null;
  const otherChanged =
    initial !== undefined &&
    (description.trim() !== initial.description ||
      categoryId !== initial.category.id ||
      (paymentMethod === NO_PAYMENT ? null : paymentMethod) !== initial.paymentMethod ||
      (initial.context === 'personal' && bank !== '' && bank !== initial.bank));
  const next = initial?.nextOccurrenceOn ?? null;
  const done = initial ? doneText(initial.generatedCount) : '';
  const fromNext = next
    ? `a partir do próximo lançamento, em ${formatDateNumeric(next, true)}.`
    : 'a partir do próximo lançamento.';

  const payer = initial
    ? findMember(household?.members ?? [], initial.paidByUserId)
    : findMember(household?.members ?? [], me.id);

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    const amountCents = parseMoneyInput(values.amount) ?? 0;
    const pm = values.paymentMethod === NO_PAYMENT ? null : values.paymentMethod;
    const dayValue = Number(values.dayOfMonth);
    const couple = values.scope === 'couple' && household;
    try {
      if (initial) {
        const changes: UpdateRecurringBody = {};
        if (values.description.trim() !== initial.description)
          changes.description = values.description.trim();
        if (amountCents !== initial.amountCents) changes.amountCents = amountCents;
        if (values.categoryId !== initial.category.id) changes.categoryId = values.categoryId;
        if (pm !== initial.paymentMethod) changes.paymentMethod = pm;
        if (initial.context === 'personal' && values.bank && values.bank !== initial.bank)
          changes.bank = values.bank;
        if (dayValue !== initial.dayOfMonth) changes.dayOfMonth = dayValue;
        if (canEditStart && values.startsOn !== initial.startsOn)
          changes.startsOn = values.startsOn;
        if (Object.keys(changes).length === 0) {
          onClose();
          return;
        }
        await onSubmit({
          kind: 'update',
          id: initial.id,
          body: updateRecurringBodySchema.parse(changes),
        });
        return;
      }
      const body = createRecurringBodySchema.parse({
        ...(couple
          ? { context: 'household', householdId: household.id }
          : { context: 'personal', type: values.type }),
        description: values.description.trim(),
        amountCents,
        categoryId: values.categoryId,
        paymentMethod: pm,
        ...(!couple && values.bank ? { bank: values.bank } : {}),
        dayOfMonth: dayValue,
        startsOn: values.startsOn,
      });
      await onSubmit({ kind: 'create', body });
    } catch (error) {
      if (error instanceof z.ZodError) {
        setFailure('Confira os campos e tente de novo.');
        return;
      }
      if (isApiError(error) && RECURRING_CONFLICT_MESSAGE[error.code]) {
        setFailure(RECURRING_CONFLICT_MESSAGE[error.code] ?? null);
        return;
      }
      const fieldErrors = fieldErrorsFromProblem(error, SERVER_FIELDS);
      fieldErrors.forEach((e, i) => {
        const field: Field =
          e.field === 'amountCents'
            ? 'amount'
            : e.field === 'context' || e.field === 'householdId'
              ? 'scope'
              : e.field;
        setError(field, { type: 'server', message: e.message }, { shouldFocus: i === 0 });
      });
      if (fieldErrors.length === 0) setFailure(errorMessage(error));
    }
  });

  const previewDates = initial?.nextOccurrences ?? [];

  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
      {failure ? (
        <FormAlert ref={alertRef} tabIndex={-1} tone="error" title="Não foi possível salvar">
          {failure}
        </FormAlert>
      ) : null}

      {editing ? null : (
        <FormAlert tone="info" title="Só o que tem o mesmo valor todo mês">
          Como aluguel, assinaturas ou um salário fixo. Contas que mudam de valor (luz, água, gás)
          continuam sendo lançadas uma a uma.
          {household ? ' Receita recorrente só no pessoal.' : ''}
        </FormAlert>
      )}

      {household || scope === 'personal' ? (
        <div className="grid gap-4 tablet:grid-cols-2">
          {household ? (
            <Controller
              control={control}
              name="scope"
              render={({ field }) => (
                <ChoiceGroup
                  legend="Onde lançar"
                  options={[
                    {
                      value: 'personal',
                      label: 'Pessoal',
                      disabled: editing && field.value !== 'personal',
                    },
                    {
                      value: 'couple',
                      label: 'Casal',
                      disabled: editing && field.value !== 'couple',
                    },
                  ]}
                  value={field.value}
                  onValueChange={(v) => {
                    field.onChange(v);
                    // O casal só tem despesas: a receita volta a ser despesa.
                    if (v === 'couple') setValue('type', 'expense');
                    // O casal não tem banco: a escolha é descartada (e volta vazia no pessoal).
                    setValue('bank', '');
                    clearErrors(['bank', 'type']);
                  }}
                  hint={editing ? 'Para mudar de lugar, cancele este e crie outro.' : undefined}
                  error={errors.scope?.message}
                />
              )}
            />
          ) : null}
          {scope === 'personal' ? (
            <Controller
              control={control}
              name="type"
              render={({ field }) => (
                <ChoiceGroup
                  legend="Tipo"
                  options={[
                    {
                      value: 'expense',
                      label: 'Despesa',
                      disabled: editing && field.value !== 'expense',
                    },
                    {
                      value: 'income',
                      label: 'Receita',
                      disabled: editing && field.value !== 'income',
                    },
                  ]}
                  value={field.value}
                  onValueChange={field.onChange}
                  hint={editing ? 'Para mudar o tipo, cancele este e crie outro.' : undefined}
                  error={errors.type?.message}
                />
              )}
            />
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-4 tablet:grid-cols-2">
        <TextField
          label="Descrição"
          placeholder={
            income ? 'Ex.: Salário, Aluguel recebido' : 'Ex.: Netflix, Aluguel, Academia'
          }
          autoComplete="off"
          maxLength={200}
          error={errors.description?.message}
          {...register('description')}
        />
        <TextField
          label="Valor por mês"
          leading="R$"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          error={errors.amount?.message}
          hint={
            amountChanged ? (
              <span aria-live="polite">
                O novo valor vale {fromNext}
                {done ? ` ${done}` : ''}
              </span>
            ) : undefined
          }
          {...register('amount')}
        />
      </div>

      <div className="grid gap-4 tablet:grid-cols-2">
        <Controller
          control={control}
          name="categoryId"
          render={({ field }) => (
            <Select
              label="Categoria"
              size="lg"
              placeholder={
                categories.isPending
                  ? 'Carregando categorias…'
                  : categories.isError
                    ? 'Não foi possível carregar'
                    : 'Escolha uma categoria'
              }
              disabled={categories.isPending || categories.isError}
              options={options.map((c) => ({ value: c.id, label: c.name }))}
              // '' (nunca undefined) volta ao placeholder ao limpar: o Select segue controlado.
              value={field.value}
              onValueChange={field.onChange}
              error={errors.categoryId?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="paymentMethod"
          render={({ field }) => (
            <Select
              label="Forma de pagamento"
              size="lg"
              options={[
                { value: NO_PAYMENT, label: 'Não informar' },
                ...PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABEL[m] })),
              ]}
              value={field.value}
              onValueChange={field.onChange}
              error={errors.paymentMethod?.message}
            />
          )}
        />
      </div>

      {scope === 'personal' ? (
        <Controller
          control={control}
          name="bank"
          render={({ field }) => (
            <ChoiceGroup
              legend="Banco"
              layout="grid-2-4"
              options={BANKS.map((b) => ({ value: b, label: BANK_LABEL[b] }))}
              value={field.value}
              onValueChange={field.onChange}
              inputRef={field.ref}
              hint={
                income
                  ? 'Banco da conta onde o dinheiro entra.'
                  : 'Banco da conta ou do cartão de onde sai o dinheiro.'
              }
              error={errors.bank?.message}
            />
          )}
        />
      ) : (
        <ReadOnlyField
          label="Quem paga"
          hint="No casal, quem paga é sempre quem criou o recorrente. A despesa é dividida meio a meio."
        >
          <span
            aria-hidden="true"
            className={cn('size-2 shrink-0 rounded-full', memberDotClass[memberOrder(payer)])}
          />
          {memberName(payer)}
        </ReadOnlyField>
      )}

      <div className="grid gap-4 tablet:grid-cols-2">
        <TextField
          label={income ? 'Dia do recebimento' : 'Dia da cobrança'}
          leading="Todo dia"
          inputMode="numeric"
          autoComplete="off"
          maxLength={2}
          inputClassName="pl-20"
          hint={lateDay ? 'Em meses mais curtos, no último dia.' : 'De 1 a 31.'}
          error={errors.dayOfMonth?.message}
          {...register('dayOfMonth')}
        />
        {canEditStart ? (
          <TextField
            label="Começa em"
            type="date"
            error={errors.startsOn?.message}
            hint={startsOn < today ? 'Meses que já passaram não são lançados.' : undefined}
            {...register('startsOn')}
          />
        ) : (
          <ReadOnlyField label="Começou em">
            <span className="tabular-nums">{formatDateNumeric(initial.startsOn, true)}</span>
          </ReadOnlyField>
        )}
      </div>

      <div aria-live="polite" className="text-body-sm text-text-subtle tabular-nums">
        {!editing ? (
          dayValid ? (
            previewText
          ) : (
            <p>
              Escolha o dia {income ? 'do recebimento' : 'da cobrança'} para ver as próximas datas.
            </p>
          )
        ) : scheduleChanged ? (
          <>
            <p>
              O novo dia vale a partir do próximo lançamento ainda não feito.
              {done ? ` ${done}` : ''}
            </p>
            {previewText}
          </>
        ) : (
          <>
            {previewDates.length > 0 ? (
              <p>
                Próximos lançamentos:{' '}
                {listText(previewDates.map((d) => formatDateNumeric(d, true)))}.
                {scope === 'couple' ? ' Cada um divide meio a meio.' : ''}
              </p>
            ) : null}
            {otherChanged && !amountChanged ? (
              <p className="mt-1 text-text">
                As mudanças valem {fromNext}
                {done ? ` ${done}` : ''}
              </p>
            ) : null}
          </>
        )}
      </div>

      <div className="flex flex-col-reverse gap-2 pt-2 tablet:flex-row tablet:items-center">
        {onCancelRecurring ? (
          <div className="tablet:mr-auto">
            <Button
              variant="ghost"
              size="lg"
              icon={<Ban aria-hidden="true" />}
              className="w-full text-negative tablet:w-auto"
              onClick={onCancelRecurring}
            >
              Cancelar recorrente
            </Button>
          </div>
        ) : null}
        <div className="flex flex-col-reverse gap-2 tablet:ml-auto tablet:flex-row">
          <Button variant="secondary" size="lg" onClick={onClose}>
            {editing ? 'Fechar' : 'Cancelar'}
          </Button>
          <Button type="submit" size="lg" loading={isSubmitting}>
            {editing ? 'Salvar' : 'Criar recorrente'}
          </Button>
        </div>
      </div>
    </form>
  );
}
