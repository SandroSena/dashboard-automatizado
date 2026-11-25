import { z } from 'zod';
import { contextKindSchema, contextShape, refineContext } from './context.js';
import { transactionTypeSchema } from './primitives.js';

export const categoryNameSchema = z.string().trim().min(1).max(40);
/** Quantidade de cores da paleta categórica (Fase 5, opção C). */
export const CATEGORY_PALETTE_SIZE = 16;
/** Índice da paleta categórica (`1` … `16`). */
export const colorIndexSchema = z.number().int().min(1).max(CATEGORY_PALETTE_SIZE);
/**
 * Cor da paleta de uma categoria: `1..16` ou `null` (sem cor da paleta — neutra, ou com
 * `customColor`). Fase 5, opção C.
 */
export const categoryColorIndexSchema = colorIndexSchema.nullable().meta({
  description:
    'Índice da paleta categórica (1–16) ou `null` (sem cor da paleta). Exclusivo com `customColor`.',
});
export type CategoryColorIndex = z.infer<typeof categoryColorIndexSchema>;

/** Formato guardado/devolvido da cor livre: `#rrggbb` minúsculo. */
export const CUSTOM_COLOR_PATTERN = /^#[0-9a-f]{6}$/;
/** Cor livre ("Personalizada") como sai da API: `#rrggbb` minúsculo ou `null`. */
export const categoryCustomColorSchema = z.string().regex(CUSTOM_COLOR_PATTERN).nullable().meta({
  description:
    'Cor livre ("Personalizada") em `#rrggbb` minúsculo, ou `null`. Exclusiva com `colorIndex`.',
});
export type CategoryCustomColor = z.infer<typeof categoryCustomColorSchema>;
/**
 * Cor livre na entrada: aceita `#rrggbb` em maiúsculas ou minúsculas e normaliza para
 * minúsculo. Outros formatos (`#abc`, `rgb()`, nomes) → 400.
 */
export const customColorInputSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Cor deve estar no formato #rrggbb')
  .toLowerCase()
  .nullable()
  .meta({ description: 'Cor livre `#rrggbb` (normalizada para minúsculo) ou `null`.' });

const COLOR_CONFLICT_MESSAGE = 'Informe colorIndex ou customColor, não os dois';

/** Regra de exclusividade: nunca `colorIndex` e `customColor` preenchidos juntos. */
function refineColorExclusive(
  v: { colorIndex?: number | null | undefined; customColor?: string | null | undefined },
  ctx: z.RefinementCtx,
): void {
  if (v.colorIndex != null && v.customColor != null) {
    ctx.addIssue({ code: 'custom', path: ['customColor'], message: COLOR_CONFLICT_MESSAGE });
  }
}

export const aliasesSchema = z.array(z.string().trim().min(1).max(40)).max(20);

const categoryRefShape = {
  id: z.uuid(),
  name: z.string(),
  kind: transactionTypeSchema,
  /** Chave estável das categorias padrão (ADR 0012); `null` nas criadas pelo usuário. */
  systemKey: z.string().nullable(),
  /** Índice da paleta (`1` … `16`) ou `null`. */
  colorIndex: categoryColorIndexSchema,
  /** Cor livre `#rrggbb` ou `null`. Os dois `null` = "Sem cor" (neutra). */
  customColor: categoryCustomColorSchema,
};

/** Categoria resumida (embutida em transações e agregações). */
export const categoryRefSchema = z.object(categoryRefShape).superRefine(refineColorExclusive);
export type CategoryRefDto = z.infer<typeof categoryRefSchema>;

export const categorySchema = z
  .object({
    ...categoryRefShape,
    context: contextKindSchema,
    householdId: z.uuid().nullable(),
    aliases: z.array(z.string()),
    archived: z.boolean(),
    archivedAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .superRefine(refineColorExclusive);
export type CategoryDto = z.infer<typeof categorySchema>;

export const listCategoriesQuerySchema = z
  .object({
    ...contextShape,
    kind: transactionTypeSchema.optional(),
    includeArchived: z.stringbool().default(false),
  })
  .superRefine(refineContext);
export type ListCategoriesQuery = z.infer<typeof listCategoriesQuerySchema>;

export const listCategoriesResponseSchema = z.object({ items: z.array(categorySchema) });

export const createCategoryBodySchema = z
  .object({
    ...contextShape,
    kind: transactionTypeSchema,
    name: categoryNameSchema,
    /** Paleta 1–16. `null`/omitida (e sem `customColor`) → "Sem cor" (neutra). */
    colorIndex: categoryColorIndexSchema.optional(),
    /** Cor livre `#rrggbb`. Exclusiva com `colorIndex`. */
    customColor: customColorInputSchema.optional(),
    aliases: aliasesSchema.optional(),
  })
  .superRefine(refineContext)
  .superRefine(refineColorExclusive);
export type CreateCategoryBody = z.infer<typeof createCategoryBodySchema>;

export const updateCategoryBodySchema = z
  .object({
    name: categoryNameSchema.optional(),
    /**
     * Cor: mandar `colorIndex` e/ou `customColor` **substitui** a cor inteira — o campo
     * omitido vira `null`. `{ colorIndex: 5 }` → paleta 5 (zera a livre);
     * `{ customColor: '#aabbcc' }` → livre (zera a paleta); `{ colorIndex: null }` ou os dois
     * `null` → "Sem cor". Os dois preenchidos → 400.
     */
    colorIndex: categoryColorIndexSchema.optional(),
    customColor: customColorInputSchema.optional(),
    aliases: aliasesSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nada para alterar')
  .superRefine(refineColorExclusive);
export type UpdateCategoryBody = z.infer<typeof updateCategoryBodySchema>;
