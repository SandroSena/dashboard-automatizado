import { z } from 'zod';
import { contextKindSchema, contextShape, refineContext } from './context.js';
import { transactionTypeSchema } from './primitives.js';

export const categoryNameSchema = z.string().trim().min(1).max(40);
export const colorIndexSchema = z.number().int().min(1).max(8);
export const aliasesSchema = z.array(z.string().trim().min(1).max(40)).max(20);

/** Categoria resumida (embutida em transações e agregações). */
export const categoryRefSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  kind: transactionTypeSchema,
  /** Chave estável das categorias padrão (ADR 0012); `null` nas criadas pelo usuário. */
  systemKey: z.string().nullable(),
  /** Índice da paleta categórica (`chart-1` … `chart-8`). */
  colorIndex: z.number().int(),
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
    colorIndex: colorIndexSchema,
    aliases: aliasesSchema.optional(),
  })
  .superRefine(refineContext);
export type CreateCategoryBody = z.infer<typeof createCategoryBodySchema>;

export const updateCategoryBodySchema = z
  .object({
    name: categoryNameSchema.optional(),
    colorIndex: colorIndexSchema.optional(),
    aliases: aliasesSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nada para alterar');
export type UpdateCategoryBody = z.infer<typeof updateCategoryBodySchema>;
