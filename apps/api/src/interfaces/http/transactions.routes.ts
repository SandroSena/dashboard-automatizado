import {
  createTransactionBodySchema,
  createTransactionResponseSchema,
  deleteTransactionQuerySchema,
  deleteTransactionResponseSchema,
  idParamSchema,
  installmentGroupParamSchema,
  installmentPurchaseSchema,
  listInstallmentPurchasesQuerySchema,
  listInstallmentPurchasesResponseSchema,
  listTransactionsQuerySchema,
  listTransactionsResponseSchema,
  searchQuerySchema,
  searchResponseSchema,
  transactionSchema,
  updateTransactionBodySchema,
  updateTransactionResponseSchema,
} from '@repo/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { CreateTransaction } from '../../application/use-cases/transactions/create-transaction.js';
import type { DeleteTransaction } from '../../application/use-cases/transactions/delete-transaction.js';
import type { GetInstallmentPurchase } from '../../application/use-cases/transactions/get-installment-purchase.js';
import type { GetTransaction } from '../../application/use-cases/transactions/get-transaction.js';
import type { ListInstallmentPurchases } from '../../application/use-cases/transactions/list-installment-purchases.js';
import type { ListTransactions } from '../../application/use-cases/transactions/list-transactions.js';
import type { SearchTransactions } from '../../application/use-cases/transactions/search-transactions.js';
import type { UpdateTransaction } from '../../application/use-cases/transactions/update-transaction.js';
import { ValidationError } from '../../domain/errors.js';
import {
  decodeCursor,
  encodeCursor,
  installmentPurchaseDto,
  installmentPurchasesPageDto,
  searchDto,
  transactionDto,
} from './dto.js';
import { anyAuth, errorResponses } from './route-helpers.js';
import { requireScope } from './security.js';

export interface TransactionRoutesDeps {
  readonly createTransaction: CreateTransaction;
  readonly updateTransaction: UpdateTransaction;
  readonly deleteTransaction: DeleteTransaction;
  readonly listTransactions: ListTransactions;
  readonly getTransaction: GetTransaction;
  readonly searchTransactions: SearchTransactions;
  readonly getInstallmentPurchase: GetInstallmentPurchase;
  readonly listInstallmentPurchases: ListInstallmentPurchases;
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
            'do usuário. `q` busca na descrição. `paidByUserId` (só no casal) filtra por quem pagou. ' +
            '`installments=only` mostra só parcelados (inclusive parcelas futuras). `bank` filtra ' +
            'pelo banco (`none` = só pessoais antigos sem banco; lançamentos do casal nunca entram). ' +
            '`recurringId` = só os gerados por aquele recorrente (fora do escopo → lista vazia).',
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
          bank: q.bank,
          paidByUserId: q.paidByUserId,
          search: q.q,
          installments: q.installments,
          recurringId: q.recurringId,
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
            'gera N lançamentos mensais vinculados (resto dos centavos na 1ª parcela). `bank` é ' +
            'obrigatório (todas as parcelas recebem o mesmo; no casal, o banco de quem pagou).',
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
      '/transactions/installment-purchases',
      {
        schema: {
          tags,
          summary: 'Compras parceladas (uma linha por compra)',
          description:
            'Para "Só parcelados → Por compra". Com `from`/`to`: só compras com parcela no ' +
            'período (e `periodItems` = essas parcelas); sem período: todas. `categoryId`, ' +
            '`type`, `paymentMethod`, `bank` e `q` valem para a parcela de referência (menor número). Mesmas regras de ' +
            '`/transactions/installments/:groupId` (hoje = já passou). `remainingCentsTotal` = ' +
            'falta pagar de **todas** as compras de despesa do filtro (todas as páginas). Só ' +
            'pessoais do usuário e casais ativos; casal fora do escopo → 404.',
          security: anyAuth,
          querystring: listInstallmentPurchasesQuerySchema,
          response: { 200: listInstallmentPurchasesResponseSchema, ...errorResponses },
        },
      },
      async (request) => {
        const q = request.query;
        const cursor = decodeCursor(q.cursor);
        if (q.cursor && !cursor) throw ValidationError.field('cursor', 'Cursor inválido');
        return installmentPurchasesPageDto(
          await deps.listInstallmentPurchases.execute(requireScope(request), {
            context: q.context,
            householdId: q.householdId,
            from: q.from,
            to: q.to,
            categoryId: q.categoryId,
            type: q.type,
            paymentMethod: q.paymentMethod,
            bank: q.bank,
            search: q.q,
            cursor,
            limit: q.limit,
          }),
        );
      },
    );

    app.get(
      '/transactions/installments/:groupId',
      {
        schema: {
          tags,
          summary: 'Compra parcelada inteira',
          description:
            'Todas as parcelas do grupo (`installment.groupId`), com total exato, já pago ' +
            '(parcelas com data até hoje, São Paulo), restante e estado de cada parcela ' +
            '(`past`/`today`/`upcoming`). Só para quem vê as parcelas (dono ou membro ativo do ' +
            'casal); senão 404.',
          security: anyAuth,
          params: installmentGroupParamSchema,
          response: { 200: installmentPurchaseSchema, ...errorResponses },
        },
      },
      async (request) =>
        installmentPurchaseDto(
          await deps.getInstallmentPurchase.execute(requireScope(request), request.params.groupId),
        ),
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
          description:
            'Sem `scope` (ou `scope=this`) altera só este lançamento. Parcelado: `scope=following` ' +
            '(esta e as próximas parcelas da compra) ou `scope=all` (todas), na mesma transação — ' +
            'em lote só mudam `categoryId`, `description`, `paymentMethod`, `bank` (só pessoal) e ' +
            '`paidByUserId` (só casal, membro ativo); `amountCents`, `occurredOn` e `type` com ' +
            'scope ≠ this → 422 `validation_failed` (campo `scope`). Não parcelado: `scope` é ' +
            'ignorado. Resposta = o lançamento pedido + `updatedCount` (parcelas alteradas).',
          security: anyAuth,
          params: idParamSchema,
          body: updateTransactionBodySchema,
          response: { 200: updateTransactionResponseSchema, ...errorResponses },
        },
      },
      async (request) => {
        const result = await deps.updateTransaction.execute(
          requireScope(request),
          request.params.id,
          request.body,
        );
        return { ...transactionDto(result), updatedCount: result.updatedCount };
      },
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
            'Casal, com limite por grupo e total. Nunca cria nem interpreta frases. `items` = um ' +
            'por lançamento; `results` = parcelas da mesma compra juntas (com `purchase`: ' +
            'groupId, total, nº de parcelas, próxima parcela), também até `limit` por grupo.',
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
        return searchDto(r);
      },
    );

    return Promise.resolve();
  };
}
