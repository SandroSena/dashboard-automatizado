import { z } from 'zod';
import { contextKindSchema, contextShape, refineContext } from './context.js';
import { transactionTypeSchema } from './primitives.js';

export const categoryNameSchema = z.string().trim().min(1).max(40);
/** Índice da paleta categórica (`chart-1` … `chart-8`). */
export const colorIndexSchema = z.number().int().min(1).max(8);
/**
 * Cor de uma categoria: `1..8` (paleta categórica) ou `null` = "Sem cor" (neutra). Fase 5,
 * opção 3: só as 8 principais têm cor por padrão; "Outros" e as demais nascem neutras.
 */
export const categoryColorIndexSchema = colorIndexSchema
  .nullable()
  .meta({ description: 'Índice da paleta categórica (1–8) ou `null` = "Sem cor" (neutra).' });
export type CategoryColorIndex = z.infer<typeof categoryColorIndexSchema>;
export const aliasesSchema = z.array(z.string().trim().min(1).max(40)).max(20);

/** Categoria resumida (embutida em transações e agregações). */
export const categoryRefSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  kind: transactionTypeSchema,
  /** Chave estável das categorias padrão (ADR 0012); `null` nas criadas pelo usuário. */
  systemKey: z.string().nullable(),
  /** Índice da paleta categórica (`chart-1` … `chart-8`) ou `null` = "Sem cor" (neutra). */
  colorIndex: categoryColorIndexSchema,
});
export type CategoryRefDto = z.infer<typeof categoryRefSchema>;

export const categorySchema = categoryRefSchema.extend({
  context: contextKindSchema,
  householdId: z.uuid().nullable(),
  aliases: z.array(z.string()),
  archived: z.boolean(),
  archivedAt: z.iso.datetime({ offset: true }).nullable(),
});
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
    /** `null` ou omitida → "Sem cor" (neutra). */
    colorIndex: categoryColorIndexSchema.optional(),
    aliases: aliasesSchema.optional(),
  })
  .superRefine(refineContext);
export type CreateCategoryBody = z.infer<typeof createCategoryBodySchema>;

export const updateCategoryBodySchema = z
  .object({
    name: categoryNameSchema.optional(),
    /** `null` tira a cor (neutra). */
    colorIndex: categoryColorIndexSchema.optional(),
    aliases: aliasesSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nada para alterar');
export type UpdateCategoryBody = z.infer<typeof updateCategoryBodySchema>;
