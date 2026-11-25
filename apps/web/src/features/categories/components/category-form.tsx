import { zodResolver } from '@hookform/resolvers/zod';
import {
  aliasesSchema,
  categoryColorIndexSchema,
  categoryNameSchema,
  customColorInputSchema,
  type CategoryDto,
} from '@repo/shared';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import type { ChartColorIndex } from '@/components/ui/data-table';
import { FormAlert } from '@/components/ui/form-alert';
import { TextField } from '@/components/ui/text-field';
import { errorMessage, fieldErrorsFromProblem, isApiError } from '@/lib/api-client';
import { fieldErrorMap } from '@/lib/form';
import { isCustomColor, isPaletteColor } from '@/lib/category-marks';
import { CategoryColorField, type ColorNeighbor } from './category-color-field';

export { NO_COLOR_LABEL } from './category-color-field';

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
  .object({
    name: categoryNameSchema,
    color: z.object({
      colorIndex: categoryColorIndexSchema,
      customColor: customColorInputSchema,
    }),
    aliases: z.string(),
  })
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
  color: () => 'Escolha uma cor.',
  aliases: () => 'Até 20 apelidos, cada um com até 40 caracteres.',
});

export interface CategoryFormValues {
  name: string;
  /** Cor pronta (1–16). Exclusiva com `customColor`; os dois `null` = "Sem cor" (neutra). */
  colorIndex: number | null;
  /** Cor livre `#rrggbb` ("Personalizada"). */
  customColor: string | null;
  aliases: string[];
}

export interface CategoryFormProps {
  initial?: CategoryDto;
  /** Outras categorias do mesmo tipo e contexto: base do aviso "cor muito parecida". */
  neighbors?: readonly ColorNeighbor[];
  submitLabel: string;
  onSubmit: (values: CategoryFormValues) => Promise<void>;
  onCancel: () => void;
}

const NO_NEIGHBORS: readonly ColorNeighbor[] = [];

/** Nome, cor (16 prontas, "Sem cor" ou "Personalizada" — sempre com nome) e apelidos do Claude. */
export function CategoryForm({
  initial,
  neighbors = NO_NEIGHBORS,
  submitLabel,
  onSubmit,
  onCancel,
}: CategoryFormProps) {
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
      // Nova categoria nasce neutra ("Sem cor"); a pessoa escolhe uma das 16 ou uma livre.
      color: {
        colorIndex: initial && isPaletteColor(initial.colorIndex) ? initial.colorIndex : null,
        customColor:
          initial && !isPaletteColor(initial.colorIndex) && isCustomColor(initial.customColor)
            ? initial.customColor.toLowerCase()
            : null,
      },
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
        colorIndex: v.color.colorIndex,
        customColor: v.color.colorIndex === null ? v.color.customColor : null,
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
      const fields = fieldErrorsFromProblem(error, [
        'name',
        'colorIndex',
        'customColor',
        'aliases',
      ] as const);
      fields.forEach((f, i) => {
        const field = f.field === 'colorIndex' || f.field === 'customColor' ? 'color' : f.field;
        setError(field, { type: 'server', message: f.message }, { shouldFocus: i === 0 });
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
        name="color"
        render={({ field }) => (
          <CategoryColorField
            value={{
              colorIndex: isPaletteColor(field.value.colorIndex)
                ? (field.value.colorIndex satisfies ChartColorIndex)
                : null,
              customColor: field.value.customColor,
            }}
            onChange={field.onChange}
            neighbors={neighbors}
            error={errors.color?.message}
          />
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
