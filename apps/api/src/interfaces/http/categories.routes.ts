import {
  categorySchema,
  createCategoryBodySchema,
  idParamSchema,
  listCategoriesQuerySchema,
  listCategoriesResponseSchema,
  updateCategoryBodySchema,
} from '@repo/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { ArchiveCategory } from '../../application/use-cases/categories/archive-category.js';
import type { CreateCategory } from '../../application/use-cases/categories/create-category.js';
import type { DeleteCategory } from '../../application/use-cases/categories/delete-category.js';
import type { ListCategories } from '../../application/use-cases/categories/list-categories.js';
import type { UnarchiveCategory } from '../../application/use-cases/categories/unarchive-category.js';
import type { UpdateCategory } from '../../application/use-cases/categories/update-category.js';
import { categoryDto } from './dto.js';
import { anyAuth, errorResponses } from './route-helpers.js';
import { requireScope } from './security.js';

export interface CategoryRoutesDeps {
  readonly listCategories: ListCategories;
  readonly createCategory: CreateCategory;
  readonly updateCategory: UpdateCategory;
  readonly archiveCategory: ArchiveCategory;
  readonly unarchiveCategory: UnarchiveCategory;
  readonly deleteCategory: DeleteCategory;
}

const tags = ['Categorias'];

export function categoryRoutes(deps: CategoryRoutesDeps): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/categories',
      {
        schema: {
          tags,
          summary: 'Categorias do contexto',
          description: 'Ativas por padrão; `includeArchived=true` inclui as arquivadas.',
          security: anyAuth,
          querystring: listCategoriesQuerySchema,
          response: { 200: listCategoriesResponseSchema, ...errorResponses },
        },
      },
      async (request) => ({
        items: (await deps.listCategories.execute(requireScope(request), request.query)).map(
          categoryDto,
        ),
      }),
    );

    app.post(
      '/categories',
      {
        schema: {
          tags,
          summary: 'Criar categoria',
          description:
            'Sem `system_key`. O casal só aceita categorias de despesa. Cor: `colorIndex` 1–16 (paleta) **ou** `customColor` `#rrggbb` (normalizado para minúsculo); os dois juntos → 400; nenhum (ou `null`) = "Sem cor" (neutra).',
          security: anyAuth,
          body: createCategoryBodySchema,
          response: { 201: categorySchema, ...errorResponses },
        },
      },
      async (request, reply) =>
        reply
          .status(201)
          .send(
            categoryDto(await deps.createCategory.execute(requireScope(request), request.body)),
          ),
    );

    app.patch(
      '/categories/:id',
      {
        schema: {
          tags,
          summary: 'Editar categoria',
          description:
            'Renomear/recolorir não altera a `system_key`. Mandar `colorIndex` e/ou `customColor` substitui a cor inteira (o omitido vira `null`): `{ colorIndex: 5 }` zera a cor livre, `{ customColor: "#aabbcc" }` zera a paleta, `{ colorIndex: null }` = "Sem cor". Os dois preenchidos → 400.',
          security: anyAuth,
          params: idParamSchema,
          body: updateCategoryBodySchema,
          response: { 200: categorySchema, ...errorResponses },
        },
      },
      async (request) =>
        categoryDto(
          await deps.updateCategory.execute(requireScope(request), request.params.id, request.body),
        ),
    );

    app.post(
      '/categories/:id/archive',
      {
        schema: {
          tags,
          summary: 'Arquivar categoria',
          security: anyAuth,
          params: idParamSchema,
          response: { 200: categorySchema, ...errorResponses },
        },
      },
      async (request) =>
        categoryDto(await deps.archiveCategory.execute(requireScope(request), request.params.id)),
    );

    app.post(
      '/categories/:id/unarchive',
      {
        schema: {
          tags,
          summary: 'Reativar categoria',
          security: anyAuth,
          params: idParamSchema,
          response: { 200: categorySchema, ...errorResponses },
        },
      },
      async (request) =>
        categoryDto(await deps.unarchiveCategory.execute(requireScope(request), request.params.id)),
    );

    app.delete(
      '/categories/:id',
      {
        schema: {
          tags,
          summary: 'Apagar categoria',
          description:
            'Só categorias criadas pelo usuário e sem lançamentos; senão 409 (arquive em vez de apagar).',
          security: anyAuth,
          params: idParamSchema,
          response: { 204: z.null(), ...errorResponses },
        },
      },
      async (request, reply) => {
        await deps.deleteCategory.execute(requireScope(request), request.params.id);
        return reply.status(204).send(null);
      },
    );

    return Promise.resolve();
  };
}
