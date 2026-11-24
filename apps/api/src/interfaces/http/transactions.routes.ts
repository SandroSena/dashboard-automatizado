import {
  createTransactionBodySchema,
  createTransactionResponseSchema,
  deleteTransactionQuerySchema,
  deleteTransactionResponseSchema,
  idParamSchema,
  listTransactionsQuerySchema,
  listTransactionsResponseSchema,
  searchQuerySchema,
  searchResponseSchema,
  transactionSchema,
  updateTransactionBodySchema,
} from '@repo/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { CreateTransaction } from '../../application/use-cases/transactions/create-transaction.js';
import type { DeleteTransaction } from '../../application/use-cases/transactions/delete-transaction.js';
import type { GetTransaction } from '../../application/use-cases/transactions/get-transaction.js';
import type { ListTransactions } from '../../application/use-cases/transactions/list-transactions.js';
import type { SearchTransactions } from '../../application/use-cases/transactions/search-transactions.js';
import type { UpdateTransaction } from '../../application/use-cases/transactions/update-transaction.js';
import { ValidationError } from '../../domain/errors.js';
import { decodeCursor, encodeCursor, transactionDto } from './dto.js';
import { anyAuth, errorResponses } from './route-helpers.js';
import { requireScope } from './security.js';

export interface TransactionRoutesDeps {
  readonly createTransaction: CreateTransaction;
  readonly updateTransaction: UpdateTransaction;
  readonly deleteTransaction: DeleteTransaction;
  readonly listTransactions: ListTransactions;
  readonly getTransaction: GetTransaction;
  readonly searchTransactions: SearchTransactions;
}

const tags = ['Lançamentos'];

export function transactionRoutes(deps: TransactionRoutesDeps): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/transactions',
      {
        schema: {
          tags,
          summary: 'Listar lançamentos',
          description:
            'Ordenados por data desc (paginação por cursor). `context=all` = pessoais + casais ' +
            'do usuário. `q` busca na descrição. `paidByUserId` (só no casal) filtra por quem pagou.',
          security: anyAuth,
          querystring: listTransactionsQuerySchema,
          response: { 200: listTransactionsResponseSchema, ...errorResponses },
        },
      },
      async (request) => {
        const q = request.query;
        const cursor = decodeCursor(q.cursor);
        if (q.cursor && !cursor) throw ValidationError.field('cursor', 'Cursor inválido');
        const page = await deps.listTransactions.execute(requireScope(request), {
          context: q.context,
          householdId: q.householdId,
          from: q.from,
          to: q.to,
          categoryId: q.categoryId,
          type: q.type,
          paymentMethod: q.paymentMethod,
          paidByUserId: q.paidByUserId,
          search: q.q,
          cursor,
          limit: q.limit,
        });
        return { items: page.items.map(transactionDto), nextCursor: encodeCursor(page.nextCursor) };
      },
    );

    app.post(
      '/transactions',
      {
        schema: {
          tags,
          summary: 'Lançar receita/despesa',
          description:
            'Pessoal ou do casal (só despesa, `paidByUserId` = membro ativo). `installments` ' +
            'gera N lançamentos mensais vinculados (resto dos centavos na 1ª parcela).',
          security: anyAuth,
          body: createTransactionBodySchema,
          response: { 201: createTransactionResponseSchema, ...errorResponses },
        },
      },
      async (request, reply) => {
        const created = await deps.createTransaction.execute(requireScope(request), request.body);
        return reply.status(201).send({ items: created.map(transactionDto) });
      },
    );

    app.get(
      '/transactions/:id',
      {
        schema: {
          tags,
          summary: 'Detalhe do lançamento',
          security: anyAuth,
          params: idParamSchema,
          response: { 200: transactionSchema, ...errorResponses },
        },
      },
      async (request) =>
        transactionDto(await deps.getTransaction.execute(requireScope(request), request.params.id)),
    );

    app.patch(
      '/transactions/:id',
      {
        schema: {
          tags,
          summary: 'Editar lançamento',
          description: 'Altera só este lançamento (também numa série parcelada).',
          security: anyAuth,
          params: idParamSchema,
          body: updateTransactionBodySchema,
          response: { 200: transactionSchema, ...errorResponses },
        },
      },
      async (request) =>
        transactionDto(
          await deps.updateTransaction.execute(
            requireScope(request),
            request.params.id,
            request.body,
          ),
        ),
    );

    app.delete(
      '/transactions/:id',
      {
        schema: {
          tags,
          summary: 'Excluir lançamento',
          description:
            'Parcelado: `scope=this` (só esta) ou `scope=following` (esta e as próximas).',
          security: anyAuth,
          params: idParamSchema,
          querystring: deleteTransactionQuerySchema,
          response: { 200: deleteTransactionResponseSchema, ...errorResponses },
        },
      },
      async (request) => ({
        deletedIds: await deps.deleteTransaction.execute(
          requireScope(request),
          request.params.id,
          request.query.scope,
        ),
      }),
    );

    app.get(
      '/search',
      {
        schema: {
          tags,
          summary: 'Busca de lançamentos (cabeçalho)',
          description:
            'Só procura lançamentos existentes visíveis ao usuário, agrupados em Pessoal e ' +
            'Casal, com limite por grupo e total. Nunca cria nem interpreta frases.',
          security: anyAuth,
          querystring: searchQuerySchema,
          response: { 200: searchResponseSchema, ...errorResponses },
        },
      },
      async (request) => {
        const r = await deps.searchTransactions.execute(requireScope(request), {
          query: request.query.q,
          limit: request.query.limit,
        });
        return {
          query: r.query,
          total: r.total,
          personal: { total: r.personal.total, items: r.personal.items.map(transactionDto) },
          households: r.households.map((g) => ({
            householdId: g.householdId,
            householdName: g.householdName,
            total: g.total,
            items: g.items.map(transactionDto),
          })),
        };
      },
    );

    return Promise.resolve();
  };
}
