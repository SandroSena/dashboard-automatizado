import { zodResolver } from '@hookform/resolvers/zod';
import {
  bankSchema,
  createTransactionBodySchema,
  descriptionSchema,
  isoDateSchema,
  paymentMethodSchema,
  transactionTypeSchema,
  updateTransactionBodySchema,
  updateTransactionScopeSchema,
  type CreateTransactionBody,
  type MeResponse,
  type TransactionDto,
  type UpdateTransactionBody,
  type UpdateTransactionScope,
} from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { ChoiceGroup, type ChoiceOption } from '@/components/ui/choice-group';
import { FormAlert } from '@/components/ui/form-alert';
import { Select } from '@/components/ui/select';
import { TextField } from '@/components/ui/text-field';
import { textLinkClass } from '@/components/ui/text-link';
import { categoriesOfKind, categoriesQueryOptions } from '@/lib/api/categories';
import { errorMessage, fieldErrorsFromProblem } from '@/lib/api-client';
import { activeHousehold, contextFor } from '@/lib/finance-context';
import { fieldErrorMap } from '@/lib/form';
import { formatMoneyInput, parseMoneyInput } from '@/lib/format';
import { BANK_LABEL, BANKS, PAYMENT_METHOD_LABEL, PAYMENT_METHODS } from '@/lib/labels';
import { byJoinOrder, memberName } from '@/lib/members';
import { cn } from '@/lib/utils';
import type { RecurringDraft } from '@/stores/recurring-draft-store';

export const MAX_INSTALLMENTS = 120;
const NO_PAYMENT = 'nao-informado';

/** Valores do formulário (texto como digitado; o corpo da API é montado no envio). */
const formSchema = z
  .object({
    scope: z.enum(['personal', 'couple']),
    type: transactionTypeSchema,
    amount: z.string(),
    occurredOn: isoDateSchema,
    description: descriptionSchema,
    categoryId: z.uuid(),
    paymentMethod: z.union([paymentMethodSchema, z.literal(NO_PAYMENT)]),
    /** Banco: só no pessoal (obrigatório); `''` = nenhum escolhido ainda. */
    bank: z.union([bankSchema, z.literal('')]),
    paidByUserId: z.string(),
    installments: z.string(),
    /** Edição de parcela: só esta, esta e as próximas ou todas (o `scope` do PATCH). */
    applyTo: updateTransactionScopeSchema,
  })
  .superRefine((v, ctx) => {
    const cents = parseMoneyInput(v.amount);
    if (cents === null) {
      ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Digite um valor, como 45,90.' });
    } else if (cents <= 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['amount'],
        message: 'O valor precisa ser maior que zero.',
      });
    }
    if (v.scope === 'couple' && v.type !== 'expense') {
      ctx.addIssue({ code: 'custom', path: ['type'], message: 'O casal só registra despesas.' });
    }
    if (v.scope === 'personal' && !v.bank) {
      ctx.addIssue({ code: 'custom', path: ['bank'], message: 'Escolha o banco.' });
    }
    if (v.scope === 'couple' && !v.paidByUserId) {
      ctx.addIssue({ code: 'custom', path: ['paidByUserId'], message: 'Diga quem pagou.' });
    }
    const n = Number(v.installments);
    if (!Number.isInteger(n) || n < 1 || n > MAX_INSTALLMENTS) {
      ctx.addIssue({
        code: 'custom',
        path: ['installments'],
        message: `Use de 1 a ${MAX_INSTALLMENTS} parcelas.`,
      });
    }
  });

export type TransactionFormValues = z.input<typeof formSchema>;
type Field = keyof TransactionFormValues;

const messages = fieldErrorMap<Field>({
  scope: () => 'Escolha Pessoal ou Casal.',
  type: () => 'Escolha Despesa ou Receita.',
  amount: () => 'Digite um valor, como 45,90.',
  occurredOn: () => 'Informe a data.',
  description: (issue) =>
    issue.code === 'too_big'
      ? 'Use no máximo 200 caracteres.'
      : 'Descreva o lançamento, por exemplo “Mercado”.',
  categoryId: () => 'Escolha uma categoria.',
  paymentMethod: () => 'Escolha a forma de pagamento.',
  bank: () => 'Escolha o banco.',
  paidByUserId: () => 'Diga quem pagou.',
  installments: () => `Use de 1 a ${MAX_INSTALLMENTS} parcelas.`,
  applyTo: () => 'Escolha em quais parcelas aplicar.',
});

/** Campos do contrato que podem voltar com erro do servidor (`amountCents` → "Valor"). */
const SERVER_FIELDS = [
  'type',
  'amountCents',
  'occurredOn',
  'description',
  'categoryId',
  'paymentMethod',
  'bank',
  'paidByUserId',
  'installments',
  'scope',
] as const;

/** Envio já no formato do contrato (validado com os schemas de `@repo/shared`). */
export type TransactionSubmit =
  | { kind: 'create'; body: CreateTransactionBody }
  | { kind: 'update'; id: string; body: UpdateTransactionBody };

export interface TransactionFormProps {
  me: MeResponse;
  /** Dia civil de hoje (São Paulo) — padrão da data. */
  today: string;
  /** Editar um lançamento existente (sem trocar contexto nem parcelas). */
  initial?: TransactionDto;
  defaultScope?: 'personal' | 'couple';
  defaultType?: 'expense' | 'income';
  /** Envia; lança `ApiError` em caso de falha (o formulário mapeia erros de campo). */
  onSubmit: (submit: TransactionSubmit) => Promise<void>;
  onCancel: () => void;
  /** Ações extras no rodapé, à esquerda (ex.: "Excluir"). */
  extraActions?: ReactNode;
  /**
   * Parcela: o resumo da compra no lugar do aviso simples (Fase 6 — "Parcela 3 de 10 de uma
   * compra de R$ 3.129,00 · Ver a compra inteira").
   */
  installmentNote?: ReactNode;
  /**
   * Resumo no topo do formulário (lançamento gerado por um recorrente: "Gerado pelo recorrente
   * Netflix (todo dia 12)…" + "Editar o recorrente").
   */
  topNote?: ReactNode;
  /**
   * Criar: "Repete todo mês com o mesmo valor? Criar como recorrente" (despesa à vista ou receita
   * pessoal) — recebe o que já foi preenchido.
   */
  onCreateRecurring?: (draft: RecurringDraft) => void;
}

/**
 * Escopo da edição de uma parcela — mesmo padrão da exclusão ("Só esta parcela" / "Esta e as
 * próximas"), mais "Todas as parcelas da compra". `locked`: só a 1ª opção fica disponível.
 */
function applyToOptions(
  inst: { number: number; total: number },
  locked: boolean,
): ChoiceOption<UpdateTransactionScope>[] {
  const n = String(inst.number);
  const total = String(inst.total);
  return [
    { value: 'this', label: 'Só esta parcela', hint: `Parcela ${n}.` },
    {
      value: 'following',
      label: 'Esta e as próximas',
      hint: inst.number === inst.total ? 'É a última parcela.' : `Parcelas ${n} a ${total}.`,
      disabled: locked,
    },
    {
      value: 'all',
      label: 'Todas as parcelas da compra',
      hint: `Parcelas 1 a ${total}.`,
      disabled: locked,
    },
  ];
}

function initialValues(props: TransactionFormProps): TransactionFormValues {
  const { me, today, initial, defaultScope = 'personal', defaultType = 'expense' } = props;
  const household = activeHousehold(me);
  const scope = initial ? (initial.context === 'household' ? 'couple' : 'personal') : defaultScope;
  const effectiveScope = scope === 'couple' && household ? 'couple' : 'personal';
  return {
    scope: effectiveScope,
    type: initial?.type ?? (effectiveScope === 'couple' ? 'expense' : defaultType),
    amount: initial ? formatMoneyInput(initial.amountCents) : '',
    occurredOn: initial?.occurredOn ?? today,
    description: initial?.description ?? '',
    categoryId: initial?.category.id ?? '',
    paymentMethod: initial?.paymentMethod ?? NO_PAYMENT,
    // Nenhum banco pré-marcado (nem no lançamento antigo, que ainda não tem).
    bank: effectiveScope === 'personal' ? (initial?.bank ?? '') : '',
    paidByUserId: initial?.paidByUserId ?? (household ? me.id : ''),
    installments: '1',
    applyTo: 'this',
  };
}

/**
 * Formulário de lançamento (criar/editar). Valor digitado em pt-BR vira centavos por
 * `parseMoneyInput`; regras do casal (só despesa, "quem pagou") espelham o contrato — o
 * servidor valida de novo e seus erros voltam para os campos.
 */
export function TransactionForm(props: TransactionFormProps) {
  const {
    me,
    initial,
    onSubmit,
    onCancel,
    extraActions,
    installmentNote,
    topNote,
    onCreateRecurring,
  } = props;
  const editing = initial !== undefined;
  const household = activeHousehold(me);
  const activeMembers = household ? byJoinOrder(household.members.filter((m) => !m.former)) : [];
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
  } = useForm<TransactionFormValues>({
    resolver: zodResolver(formSchema, { error: messages }),
    defaultValues: initialValues(props),
  });

  const scope = useWatch({ control, name: 'scope' });
  const type = useWatch({ control, name: 'type' });
  const ctx = contextFor(me, scope);
  const categories = useQuery(categoriesQueryOptions(ctx));
  const options: { id: string; name: string }[] = categoriesOfKind(categories.data ?? [], type);
  // Editando com categoria arquivada: ela continua na lista para não sumir do lançamento.
  if (
    initial &&
    initial.category.kind === type &&
    !options.some((c) => c.id === initial.category.id)
  ) {
    options.push({ id: initial.category.id, name: initial.category.name });
  }

  // Trocou contexto/tipo: a categoria escolhida pode não existir mais na lista.
  useEffect(() => {
    if (!categories.data) return;
    const current = getValues('categoryId');
    if (current && !options.some((c) => c.id === current)) setValue('categoryId', '');
  }, [categories.data, options, getValues, setValue]);

  useEffect(() => {
    if (failure) alertRef.current?.focus();
  }, [failure]);

  // Parcela: valor, data e tipo mudam só nesta (o servidor recusa em lote) — com qualquer um
  // deles alterado, as opções em lote ficam indisponíveis e vale "Só esta parcela".
  const [watchedAmount, watchedDate, watchedApplyTo] = useWatch({
    control,
    name: ['amount', 'occurredOn', 'applyTo'],
  });
  const editedInstallment = initial?.installment ?? null;
  const batchLocked =
    initial?.installment != null &&
    (type !== initial.type ||
      watchedDate !== initial.occurredOn ||
      parseMoneyInput(watchedAmount) !== initial.amountCents);
  const applyTo: UpdateTransactionScope = batchLocked ? 'this' : watchedApplyTo;
  // "Esta e as próximas" na última parcela altera uma só: o botão não promete "parcelas".
  const batchSave =
    editedInstallment != null &&
    (applyTo === 'all' ||
      (applyTo === 'following' && editedInstallment.number < editedInstallment.total));

  const submit = handleSubmit(async (values) => {
    setFailure(null);
    const amountCents = parseMoneyInput(values.amount) ?? 0;
    const paymentMethod = values.paymentMethod === NO_PAYMENT ? null : values.paymentMethod;
    const couple = values.scope === 'couple' && household;
    try {
      if (initial) {
        const changes: UpdateTransactionBody = {};
        if (values.type !== initial.type) changes.type = values.type;
        if (amountCents !== initial.amountCents) changes.amountCents = amountCents;
        if (values.categoryId !== initial.category.id) changes.categoryId = values.categoryId;
        if (values.occurredOn !== initial.occurredOn) changes.occurredOn = values.occurredOn;
        if (values.description.trim() !== initial.description)
          changes.description = values.description.trim();
        if (paymentMethod !== initial.paymentMethod) changes.paymentMethod = paymentMethod;
        // Banco: só no pessoal; o lançamento antigo (sem banco) ganha o escolhido ao salvar.
        if (!couple && values.bank && values.bank !== initial.bank) changes.bank = values.bank;
        if (couple && values.paidByUserId !== initial.paidByUserId)
          changes.paidByUserId = values.paidByUserId;
        if (Object.keys(changes).length === 0) {
          onCancel();
          return;
        }
        const perInstallment =
          'type' in changes || 'amountCents' in changes || 'occurredOn' in changes;
        if (initial.installment && !perInstallment && values.applyTo !== 'this')
          changes.scope = values.applyTo;
        await onSubmit({
          kind: 'update',
          id: initial.id,
          body: updateTransactionBodySchema.parse(changes),
        });
        return;
      }
      const installments = Number(values.installments);
      const body = createTransactionBodySchema.parse({
        ...(couple ? { context: 'household', householdId: household.id } : { context: 'personal' }),
        type: values.type,
        amountCents,
        categoryId: values.categoryId,
        occurredOn: values.occurredOn,
        description: values.description.trim(),
        paymentMethod,
        ...(couple
          ? { paidByUserId: values.paidByUserId }
          : values.bank
            ? { bank: values.bank }
            : {}),
        ...(installments > 1 ? { installments } : {}),
      });
      await onSubmit({ kind: 'create', body });
    } catch (error) {
      if (error instanceof z.ZodError) {
        setFailure('Confira os campos e tente de novo.');
        return;
      }
      const fieldErrors = fieldErrorsFromProblem(error, SERVER_FIELDS);
      fieldErrors.forEach((e, i) => {
        const field: Field =
          e.field === 'amountCents' ? 'amount' : e.field === 'scope' ? 'applyTo' : e.field;
        setError(field, { type: 'server', message: e.message }, { shouldFocus: i === 0 });
      });
      if (fieldErrors.length === 0) setFailure(errorMessage(error));
    }
  });

  const installments = Number(useWatch({ control, name: 'installments' }));

  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
      {failure ? (
        <FormAlert ref={alertRef} tabIndex={-1} tone="error" title="Não foi possível salvar">
          {failure}
        </FormAlert>
      ) : null}

      {topNote}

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
                  if (v === 'couple') setValue('type', 'expense');
                  // O casal não tem banco: a escolha é descartada (e volta vazia no pessoal).
                  setValue('bank', '');
                  clearErrors('bank');
                }}
                hint={editing ? 'Para mudar de lugar, exclua e lance de novo.' : undefined}
              />
            )}
          />
        ) : null}
        <Controller
          control={control}
          name="type"
          render={({ field }) => (
            <ChoiceGroup
              legend="Tipo"
              options={[
                { value: 'expense', label: 'Despesa' },
                { value: 'income', label: 'Receita', disabled: scope === 'couple' },
              ]}
              value={field.value}
              onValueChange={field.onChange}
              hint={scope === 'couple' ? 'O casal só registra despesas.' : undefined}
              error={errors.type?.message}
            />
          )}
        />
      </div>

      <div className="grid gap-4 tablet:grid-cols-2">
        <TextField
          label={installments > 1 && !editing ? 'Valor total' : 'Valor'}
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
          error={errors.occurredOn?.message}
          {...register('occurredOn')}
        />
      </div>

      <TextField
        label="Descrição"
        placeholder="Ex.: Mercado, Salário, iFood"
        autoComplete="off"
        maxLength={200}
        error={errors.description?.message}
        {...register('description')}
      />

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
                initial?.context === 'personal' && initial.bank === null
                  ? 'Este lançamento é de antes do campo Banco. Escolha um para completar.'
                  : type === 'income'
                    ? 'Banco onde o dinheiro entrou.'
                    : 'Banco da conta ou do cartão de onde saiu o dinheiro.'
              }
              error={errors.bank?.message}
            />
          )}
        />
      ) : null}

      {scope === 'couple' && activeMembers.length > 0 ? (
        <Controller
          control={control}
          name="paidByUserId"
          render={({ field }) => (
            <ChoiceGroup
              legend="Quem pagou"
              options={activeMembers.map((m) => ({ value: m.userId, label: memberName(m) }))}
              value={field.value}
              onValueChange={field.onChange}
              hint="A despesa é dividida meio a meio; quem pagou entra no acerto."
              error={errors.paidByUserId?.message}
            />
          )}
        />
      ) : null}

      {!editing && type === 'expense' ? (
        <TextField
          label="Parcelas"
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_INSTALLMENTS}
          hint={
            installments > 1
              ? `O valor total vira ${String(installments)} lançamentos mensais, a partir da data escolhida.`
              : '1 = à vista. Mais de 1 divide o valor total em parcelas mensais.'
          }
          error={errors.installments?.message}
          className="tablet:w-1/2"
          {...register('installments')}
        />
      ) : null}

      {editedInstallment ? (
        <>
          {installmentNote ?? (
            <p className="text-body-sm text-text-subtle">
              Parcela {editedInstallment.number} de {editedInstallment.total}.
            </p>
          )}
          <Controller
            control={control}
            name="applyTo"
            render={({ field }) => (
              <ChoiceGroup
                legend="Aplicar as alterações em"
                variant="cards"
                layout="grid-3"
                options={applyToOptions(editedInstallment, batchLocked)}
                value={applyTo}
                onValueChange={field.onChange}
                inputRef={field.ref}
                hintLive
                hint={
                  batchLocked
                    ? 'Valor, data e tipo mudam só nesta parcela.'
                    : scope === 'couple'
                      ? 'Nas outras parcelas mudam só categoria, descrição, forma de pagamento e quem pagou.'
                      : 'Nas outras parcelas mudam só categoria, descrição, forma de pagamento e banco.'
                }
                error={errors.applyTo?.message}
              />
            )}
          />
        </>
      ) : null}

      {!editing &&
      onCreateRecurring &&
      (type === 'expense' ? installments <= 1 : scope === 'personal') ? (
        <p className="text-body-sm text-text-subtle">
          Repete todo mês com o mesmo valor?{' '}
          <button
            type="button"
            className={cn(textLinkClass, 'cursor-pointer')}
            onClick={() => {
              const v = getValues();
              const day = Number(v.occurredOn.slice(8, 10));
              onCreateRecurring({
                scope: v.scope,
                type: v.scope === 'personal' ? v.type : 'expense',
                description: v.description.trim(),
                amount: v.amount,
                categoryId: v.categoryId,
                paymentMethod: v.paymentMethod === NO_PAYMENT ? null : v.paymentMethod,
                bank: v.scope === 'personal' && v.bank ? v.bank : null,
                dayOfMonth: Number.isInteger(day) && day >= 1 ? day : null,
              });
            }}
          >
            Criar como recorrente
          </button>
        </p>
      ) : null}

      <div className="flex flex-col-reverse gap-2 pt-2 tablet:flex-row tablet:items-center">
        {extraActions ? <div className="tablet:mr-auto">{extraActions}</div> : null}
        <div className="flex flex-col-reverse gap-2 tablet:ml-auto tablet:flex-row">
          <Button variant="secondary" size="lg" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit" size="lg" loading={isSubmitting}>
            {!editing ? 'Lançar' : batchSave ? 'Salvar parcelas' : 'Salvar alterações'}
          </Button>
        </div>
      </div>
    </form>
  );
}
