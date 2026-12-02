import {
  createRecurringBodySchema,
  idParamSchema,
  listRecurringQuerySchema,
  listRecurringResponseSchema,
  previewRecurringBodySchema,
  previewRecurringResponseSchema,
  recurringChangeResponseSchema,
  recurringSchema,
  updateRecurringBodySchema,
} from '@repo/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { CancelRecurringExpense } from '../../application/use-cases/recurring/cancel-recurring-expense.js';
import type { CreateRecurringExpense } from '../../application/use-cases/recurring/create-recurring-expense.js';
import type { GetRecurringExpense } from '../../application/use-cases/recurring/get-recurring-expense.js';
import type { ListRecurringExpenses } from '../../application/use-cases/recurring/list-recurring-expenses.js';
import type { PreviewRecurringSchedule } from '../../application/use-cases/recurring/preview-recurring-schedule.js';
import type { UpdateRecurringExpense } from '../../application/use-cases/recurring/update-recurring-expense.js';
import { recurringChangeDto, recurringDto, recurringListDto, recurringPreviewDto } from './dto.js';
import { anyAuth, errorResponses } from './route-helpers.js';
import { requireScope } from './security.js';

export interface RecurringRoutesDeps {
  readonly createRecurring: CreateRecurringExpense;
  readonly updateRecurring: UpdateRecurringExpense;
  readonly cancelRecurring: CancelRecurringExpense;
  readonly listRecurring: ListRecurringExpenses;
  readonly getRecurring: GetRecurringExpense;
  readonly previewRecurring: PreviewRecurringSchedule;
}

const tags = ['Recorrentes'];

/**
 * Recorrentes (ADR 0027): despesas de valor fixo (pessoal ou casal) e receitas de valor fixo
 * (só pessoal). Sessão ou token pessoal; escrita exige escopo `write` (o hook
 * de segurança recusa métodos não seguros com `read`). Recorrente de outra pessoa ou de casal
 * fora do escopo → 404.
 */
export function recurringRoutes(deps: RecurringRoutesDeps): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/recurring',
      {
        schema: {
          tags,
          summary: 'Listar recorrentes',
          description:
            '`context=all` (padrão) = pessoais do usuário + casais ativos. `status` = `active` ' +
            '(padrão), `canceled` ou `all`. Ativos primeiro, pela próxima cobrança. `summary`: ' +
            '`monthlyTotalCents` = soma das **despesas** ativas já iniciadas (`startsOn` ≤ hoje) ' +
            'da lista; `monthlyIncomeCents` = soma das **receitas** ativas já iniciadas (só ' +
            'pessoais; casal → 0); ' +
            '`yourShareCents` só com `context=household` — a parte de quem pergunta, somada por ' +
            'recorrente (quem criou arca com o centavo ímpar; o outro deve `floor(valor/2)`), ' +
            '`null` nos outros contextos.',
          security: anyAuth,
          querystring: listRecurringQuerySchema,
          response: { 200: listRecurringResponseSchema, ...errorResponses },
        },
      },
      async (request) => {
        const q = request.query;
        const result = await deps.listRecurring.execute(requireScope(request), {
          context: q.context,
          householdId: q.householdId,
          status: q.status,
        });
        return recurringListDto(result);
      },
    );

    app.post(
      '/recurring',
      {
        schema: {
          tags,
          summary: 'Criar recorrente',
          description:
            'Lançamento de **valor fixo** todo mês. `type` = `expense` (padrão; pessoal ou casal) ' +
            'ou `income` (**só pessoal**, ex.: salário fixo — no casal → 400 "No casal, ' +
            'recorrente é só despesa…"). Categoria de outro tipo → 422. `bank` obrigatório no ' +
            'pessoal e proibido ' +
            'no casal (400). Casal: membro ativo; os lançamentos saem pagos por quem criou. Lança ' +
            'automaticamente no `dayOfMonth` (mês curto → último dia). Sem retroativo: a 1ª ' +
            'cobrança é a primeira data ≥ max(`startsOn`, hoje); se for **hoje**, o lançamento sai ' +
            'já nesta chamada (`generated`).',
          security: anyAuth,
          body: createRecurringBodySchema,
          response: { 201: recurringChangeResponseSchema, ...errorResponses },
        },
      },
      async (request, reply) => {
        const result = await deps.createRecurring.execute(requireScope(request), request.body);
        return reply.status(201).send(recurringChangeDto(result));
      },
    );

    app.post(
      '/recurring/preview',
      {
        schema: {
          tags,
          summary: 'Prévia das datas de cobrança (não grava)',
          description:
            'Sem efeito colateral. Criação: o mesmo corpo do `POST /api/recurring` (só ' +
            '`dayOfMonth` e `startsOn` são validados; o resto é ignorado) → 1ª cobrança = ' +
            'primeira data ≥ max(`startsOn`, hoje), mês curto → último dia. Edição: ' +
            '`recurringId` + `dayOfMonth`/`startsOn` do PATCH (omitidos = os atuais) → mesma ' +
            'regra do PATCH a partir do cursor. Recorrente fora do escopo → 404; cancelado → 409 ' +
            '`recurring_canceled`; `startsOn` depois do 1º lançamento → 422. Por ser POST, token ' +
            '`read` não usa.',
          security: anyAuth,
          body: previewRecurringBodySchema,
          response: { 200: previewRecurringResponseSchema, ...errorResponses },
        },
      },
      async (request) =>
        recurringPreviewDto(
          await deps.previewRecurring.execute(requireScope(request), request.body),
        ),
    );

    app.get(
      '/recurring/:id',
      {
        schema: {
          tags,
          summary: 'Detalhe do recorrente',
          security: anyAuth,
          params: idParamSchema,
          response: { 200: recurringSchema, ...errorResponses },
        },
      },
      async (request) =>
        recurringDto(await deps.getRecurring.execute(requireScope(request), request.params.id)),
    );

    app.patch(
      '/recurring/:id',
      {
        schema: {
          tags,
          summary: 'Alterar recorrente',
          description:
            'Vale a partir da próxima cobrança ainda não lançada (`nextOccurrenceOn`, inclusive ' +
            'a deste mês se ainda não saiu); lançamentos já gerados não mudam. `dayOfMonth` ' +
            'recalcula a cobrança do mês ainda não lançado (se o novo dia já passou, ela sai ' +
            'agora, em `generated`). `startsOn` só antes da 1ª cobrança (422). No casal qualquer ' +
            'membro ativo altera. `type` é imutável (diferente do atual → 422). Cancelado → 409 ' +
            '`recurring_canceled`.',
          security: anyAuth,
          params: idParamSchema,
          body: updateRecurringBodySchema,
          response: { 200: recurringChangeResponseSchema, ...errorResponses },
        },
      },
      async (request) =>
        recurringChangeDto(
          await deps.updateRecurring.execute(
            requireScope(request),
            request.params.id,
            request.body,
          ),
        ),
    );

    app.post(
      '/recurring/:id/cancel',
      {
        schema: {
          tags,
          summary: 'Cancelar recorrente',
          description:
            'Para as cobranças futuras e mantém os lançamentos já gerados (por isso é uma ação, ' +
            'não `DELETE`: o recorrente continua visível como cancelado). Idempotente. Sem ' +
            'reativar: para voltar, crie outro.',
          security: anyAuth,
          params: idParamSchema,
          response: { 200: recurringSchema, ...errorResponses },
        },
      },
      async (request) =>
        recurringDto(await deps.cancelRecurring.execute(requireScope(request), request.params.id)),
    );

    return Promise.resolve();
  };
}
