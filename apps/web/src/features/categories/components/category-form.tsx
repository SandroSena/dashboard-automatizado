import { zodResolver } from '@hookform/resolvers/zod';
import {
  aliasesSchema,
  categoryColorIndexSchema,
  categoryNameSchema,
  type CategoryColorIndex,
  type CategoryDto,
} from '@repo/shared';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { categoryBarClass, chartDotClass, type ChartColorIndex } from '@/components/ui/data-table';
import { FormAlert } from '@/components/ui/form-alert';
import { TextField } from '@/components/ui/text-field';
import { errorMessage, fieldErrorsFromProblem, isApiError } from '@/lib/api-client';
import { fieldErrorMap } from '@/lib/form';
import { isPaletteColor } from '@/lib/category-marks';
import { cn } from '@/lib/utils';

/** Nome de cada cor da paleta (o rótulo do botão — nunca só a cor). */
const COLOR_NAMES = [
  'Azul',
  'Ocre',
  'Verde',
  'Vinho',
  'Mostarda',
  'Roxo',
  'Cinza',
  'Marrom',
] as const;

/** Rótulo da opção neutra (`colorIndex: null`). */
export const NO_COLOR_LABEL = 'Sem cor';

const COLOR_OPTIONS: readonly { value: CategoryColorIndex; label: string }[] = [
  ...COLOR_NAMES.map((label, i) => ({ value: (i + 1) as ChartColorIndex, label })),
  { value: null, label: NO_COLOR_LABEL },
];

/** "iFood, delivery" → ["iFood", "delivery"] (sem vazios nem repetidos). */
export function parseAliases(text: string): string[] {
  const seen = new Set<string>();
  return text
    .split(',')
    .map((a) => a.trim())
    .filter((a) => {
      const k = a.toLocaleLowerCase('pt-BR');
      if (!a || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

const formSchema = z
  .object({ name: categoryNameSchema, colorIndex: categoryColorIndexSchema, aliases: z.string() })
  .superRefine((v, ctx) => {
    if (!aliasesSchema.safeParse(parseAliases(v.aliases)).success) {
      ctx.addIssue({
        code: 'custom',
        path: ['aliases'],
        message: 'Até 20 apelidos, cada um com até 40 caracteres.',
      });
    }
  });
type Values = z.input<typeof formSchema>;

const messages = fieldErrorMap<keyof Values>({
  name: (issue) =>
    issue.code === 'too_big' ? 'Use no máximo 40 caracteres.' : 'Dê um nome, por exemplo “Pets”.',
  colorIndex: () => 'Escolha uma cor.',
  aliases: () => 'Até 20 apelidos, cada um com até 40 caracteres.',
});

export interface CategoryFormValues {
  name: string;
  /** `null` = "Sem cor" (neutra). */
  colorIndex: CategoryColorIndex;
  aliases: string[];
}

export interface CategoryFormProps {
  initial?: CategoryDto;
  submitLabel: string;
  onSubmit: (values: CategoryFormValues) => Promise<void>;
  onCancel: () => void;
}

/** Nome, cor da paleta (1–8, com nome — nunca só cor) e apelidos usados pelo Claude. */
export function CategoryForm({ initial, submitLabel, onSubmit, onCancel }: CategoryFormProps) {
  const [failure, setFailure] = useState<string | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(formSchema, { error: messages }),
    defaultValues: {
      name: initial?.name ?? '',
      // Nova categoria nasce neutra: as 8 cores já são das principais (Fase 5, opção 3).
      colorIndex: initial && isPaletteColor(initial.colorIndex) ? initial.colorIndex : null,
      aliases: initial?.aliases.join(', ') ?? '',
    },
  });

  useEffect(() => {
    if (failure) alertRef.current?.focus();
  }, [failure]);

  const submit = handleSubmit(async (v) => {
    setFailure(null);
    try {
      await onSubmit({
        name: v.name.trim(),
        colorIndex: v.colorIndex,
        aliases: parseAliases(v.aliases),
      });
    } catch (error) {
      if (isApiError(error) && error.code === 'category_name_taken') {
        setError(
          'name',
          { type: 'server', message: 'Já existe uma categoria com esse nome.' },
          { shouldFocus: true },
        );
        return;
      }
      const fields = fieldErrorsFromProblem(error, ['name', 'colorIndex', 'aliases'] as const);
      fields.forEach((f, i) => {
        setError(f.field, { type: 'server', message: f.message }, { shouldFocus: i === 0 });
      });
      if (fields.length === 0) setFailure(errorMessage(error));
    }
  });

  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
      {failure ? (
        <FormAlert ref={alertRef} tabIndex={-1} tone="error" title="Não foi possível salvar">
          {failure}
        </FormAlert>
      ) : null}
      <TextField
        label="Nome"
        maxLength={40}
        autoComplete="off"
        error={errors.name?.message}
        {...register('name')}
      />
      <Controller
        control={control}
        name="colorIndex"
        render={({ field }) => (
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-label text-text">Cor nos gráficos</legend>
            <div className="flex flex-wrap gap-1">
              {COLOR_OPTIONS.map(({ value, label }) => {
                const checked = field.value === value;
                return (
                  <label
                    key={label}
                    className={cn(
                      'inline-flex size-10 cursor-pointer items-center justify-center rounded-full',
                      'has-focus-visible:outline-(length:--size-focus-ring-width) has-focus-visible:outline-offset-(--size-focus-ring-offset) has-focus-visible:outline-focus has-focus-visible:outline-solid',
                    )}
                  >
                    <input
                      type="radio"
                      name="cor"
                      value={value ?? 'sem-cor'}
                      checked={checked}
                      onChange={() => {
                        field.onChange(value);
                      }}
                      aria-label={label}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={cn(
                        'block size-6 rounded-full',
                        isPaletteColor(value) ? chartDotClass[value] : categoryBarClass('other'),
                        checked && 'ring-2 ring-text ring-offset-2 ring-offset-surface-overlay',
                      )}
                    />
                  </label>
                );
              })}
            </div>
            <p className="text-body-sm text-text-subtle">
              “{NO_COLOR_LABEL}” aparece vazada nos gráficos e listas.
            </p>
          </fieldset>
        )}
      />
      <TextField
        label="Apelidos (opcional)"
        hint="Separe por vírgula. O Claude usa para achar a categoria: “ifood, delivery”."
        autoComplete="off"
        error={errors.aliases?.message}
        {...register('aliases')}
      />
      <div className="flex flex-col-reverse gap-2 tablet:flex-row tablet:justify-end">
        <Button variant="secondary" size="lg" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" size="lg" loading={isSubmitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
