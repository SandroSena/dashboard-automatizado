import {
  categorySchema,
  listCategoriesResponseSchema,
  type CategoryDto,
  type CreateCategoryBody,
  type TransactionType,
  type UpdateCategoryBody,
} from '@repo/shared';
import { queryOptions } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { contextKey, contextParams, toSearch, type FinanceContext } from '@/lib/finance-context';
import { queryRoots } from './keys';

export const categoryKeys = {
  list: (ctx: FinanceContext, includeArchived: boolean) =>
    [...queryRoots.categories, contextKey(ctx), { includeArchived }] as const,
};

/** Categorias do contexto (ativas; `includeArchived` traz também as arquivadas). */
export const categoriesQueryOptions = (ctx: FinanceContext, includeArchived = false) =>
  queryOptions({
    queryKey: categoryKeys.list(ctx, includeArchived),
    queryFn: ({ signal }): Promise<CategoryDto[]> =>
      apiRequest(
        `/api/categories${toSearch({ ...contextParams(ctx), includeArchived: includeArchived || undefined })}`,
        { schema: listCategoriesResponseSchema, signal },
      ).then((r) => r.items),
    staleTime: 5 * 60 * 1000,
  });

/** Só as categorias de um tipo, em ordem alfabética pt-BR. */
export function categoriesOfKind(
  items: readonly CategoryDto[],
  kind: TransactionType,
): CategoryDto[] {
  return items.filter((c) => c.kind === kind).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

export function createCategory(body: CreateCategoryBody): Promise<CategoryDto> {
  return apiRequest('/api/categories', { method: 'POST', body, schema: categorySchema });
}

export function updateCategory(id: string, body: UpdateCategoryBody): Promise<CategoryDto> {
  return apiRequest(`/api/categories/${id}`, { method: 'PATCH', body, schema: categorySchema });
}

export function setCategoryArchived(id: string, archived: boolean): Promise<CategoryDto> {
  return apiRequest(`/api/categories/${id}/${archived ? 'archive' : 'unarchive'}`, {
    method: 'POST',
    schema: categorySchema,
  });
}

/** Mensagens pt-BR dos conflitos de categoria (`code` estável da API). */
export const CATEGORY_CONFLICT_MESSAGE: Record<string, string> = {
  category_is_default: 'Categorias padrão não podem ser excluídas. Arquive para escondê-la.',
  category_has_transactions:
    'Esta categoria tem lançamentos. Arquive em vez de excluir: o histórico continua.',
  category_name_taken: 'Já existe uma categoria com esse nome.',
  category_has_recurring:
    'Esta categoria é usada por um gasto recorrente. Arquive em vez de excluir, ou troque a categoria do recorrente.',
};

export async function deleteCategory(id: string): Promise<void> {
  await apiRequest(`/api/categories/${id}`, { method: 'DELETE' });
}
