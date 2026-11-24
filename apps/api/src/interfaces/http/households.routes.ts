import {
  acceptInviteResponseSchema,
  createHouseholdBodySchema,
  createInviteBodySchema,
  createInviteResponseSchema,
  createSettlementBodySchema,
  householdBalanceSchema,
  householdMembersResponseSchema,
  householdParamSchema,
  householdResponseSchema,
  invitePreviewSchema,
  inviteTokenBodySchema,
  leaveHouseholdResponseSchema,
  listSettlementsResponseSchema,
  settlementParamSchema,
  settlementSchema,
  spendingByMemberQuerySchema,
  spendingByMemberSchema,
} from '@repo/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { RateLimiter } from '../../application/ports/system.js';
import type { AcceptInvite } from '../../application/use-cases/households/accept-invite.js';
import type { CreateHousehold } from '../../application/use-cases/households/create-household.js';
import type { DeleteSettlement } from '../../application/use-cases/households/delete-settlement.js';
import type { GetHouseholdBalance } from '../../application/use-cases/households/get-household-balance.js';
import type { GetHouseholdSpendingByMember } from '../../application/use-cases/households/get-household-spending-by-member.js';
import type { GetInvite } from '../../application/use-cases/households/get-invite.js';
import type { InviteToHousehold } from '../../application/use-cases/households/invite-to-household.js';
import type { LeaveHousehold } from '../../application/use-cases/households/leave-household.js';
import type { ListHouseholdMembers } from '../../application/use-cases/households/list-household-members.js';
import type { ListSettlements } from '../../application/use-cases/households/list-settlements.js';
import { memberViews } from '../../application/use-cases/households/member-view.js';
import type { RegisterSettlement } from '../../application/use-cases/households/register-settlement.js';
import { categoryRefDto, iso, isoOrNull, memberDto, periodDto, settlementDto } from './dto.js';
import { anyAuth, errorResponses } from './route-helpers.js';
import { enforceRateLimit, requireScope } from './security.js';

export interface HouseholdRoutesDeps {
  readonly baseUrl: string;
  readonly rateLimiter: RateLimiter;
  readonly createHousehold: CreateHousehold;
  readonly inviteToHousehold: InviteToHousehold;
  readonly getInvite: GetInvite;
  readonly acceptInvite: AcceptInvite;
  readonly listHouseholdMembers: ListHouseholdMembers;
  readonly getHouseholdBalance: GetHouseholdBalance;
  readonly getHouseholdSpendingByMember: GetHouseholdSpendingByMember;
  readonly registerSettlement: RegisterSettlement;
  readonly listSettlements: ListSettlements;
  readonly deleteSettlement: DeleteSettlement;
  readonly leaveHousehold: LeaveHousehold;
}

/** Limites (skill auth-security): convites e aceite. */
export const INVITE_CREATE_RULE = { windowSeconds: 60 * 60, max: 20 } as const;
export const INVITE_PREVIEW_RULE = { windowSeconds: 15 * 60, max: 30 } as const;
export const INVITE_ACCEPT_RULE = { windowSeconds: 15 * 60, max: 10 } as const;

const tags = ['Casal'];

export function householdRoutes(deps: HouseholdRoutesDeps): FastifyPluginAsyncZod {
  return (app) => {
    app.post(
      '/households',
      {
        schema: {
          tags,
          summary: 'Criar casal',
          description: 'Quem cria vira owner; cria as categorias de despesa padrão do casal.',
          security: anyAuth,
          body: createHouseholdBodySchema,
          response: { 201: householdResponseSchema, ...errorResponses },
        },
      },
      async (request, reply) => {
        const scope = requireScope(request);
        const entry = await deps.createHousehold.execute(scope, request.body);
        return reply.status(201).send({
          id: entry.household.id,
          name: entry.household.name,
          role: 'owner',
          members: memberViews(entry, scope).map(memberDto),
        });
      },
    );

    app.get(
      '/households/:householdId/members',
      {
        schema: {
          tags,
          summary: 'Membros do casal',
          description: 'Ativos e ex-membros (`former: true`), na ordem de entrada (cor fixa).',
          security: anyAuth,
          params: householdParamSchema,
          response: { 200: householdMembersResponseSchema, ...errorResponses },
        },
      },
      async (request) => ({
        members: (
          await deps.listHouseholdMembers.execute(requireScope(request), request.params.householdId)
        ).map(memberDto),
      }),
    );

    app.post(
      '/households/:householdId/invites',
      {
        schema: {
          tags,
          summary: 'Gerar link de convite',
          description:
            'O token aparece só nesta resposta (guardamos o hash). Expira em 7 dias; uso único.',
          security: anyAuth,
          params: householdParamSchema,
          body: createInviteBodySchema,
          response: { 201: createInviteResponseSchema, ...errorResponses },
        },
      },
      async (request, reply) => {
        const scope = requireScope(request);
        await enforceRateLimit(
          deps.rateLimiter,
          `invite-create:${scope.userId}`,
          INVITE_CREATE_RULE,
        );
        const { invite, token } = await deps.inviteToHousehold.execute(
          scope,
          request.params.householdId,
          request.body,
        );
        return reply.status(201).send({
          id: invite.id,
          token,
          url: `${deps.baseUrl}/convite#${token}`,
          expiresAt: iso(invite.props.expiresAt),
        });
      },
    );

    app.post(
      '/invites/preview',
      {
        config: { public: true },
        schema: {
          tags,
          summary: 'Ver convite (tela de aceite)',
          description:
            'Sem login. Token no corpo (nunca na URL). Nome do casal e de quem convidou só ' +
            'quando o convite está pendente.',
          body: inviteTokenBodySchema,
          response: { 200: invitePreviewSchema, ...errorResponses },
        },
      },
      async (request) => {
        await enforceRateLimit(
          deps.rateLimiter,
          `invite-preview:${request.ip}`,
          INVITE_PREVIEW_RULE,
        );
        const p = await deps.getInvite.execute(request.body.token);
        return { ...p, expiresAt: iso(p.expiresAt) };
      },
    );

    app.post(
      '/invites/accept',
      {
        config: { sessionOnly: true },
        schema: {
          tags,
          summary: 'Aceitar convite',
          description:
            'Entra no casal. Quem se cadastra com `inviteToken` já entra automaticamente.',
          security: [{ sessionCookie: [] }],
          body: inviteTokenBodySchema,
          response: { 200: acceptInviteResponseSchema, ...errorResponses },
        },
      },
      async (request) => {
        const scope = requireScope(request);
        await enforceRateLimit(
          deps.rateLimiter,
          `invite-accept:${scope.userId}`,
          INVITE_ACCEPT_RULE,
        );
        return deps.acceptInvite.execute(scope, request.body);
      },
    );

    app.get(
      '/households/:householdId/balance',
      {
        schema: {
          tags,
          summary: 'Saldo acumulado do casal',
          description:
            'Dados estruturados (devedor, credor, valor, `viewerRole`); a frase fica no front.',
          security: anyAuth,
          params: householdParamSchema,
          response: { 200: householdBalanceSchema, ...errorResponses },
        },
      },
      async (request) => {
        const b = await deps.getHouseholdBalance.execute(
          requireScope(request),
          request.params.householdId,
        );
        return {
          householdId: b.householdId,
          status: b.status,
          debtorUserId: b.debtorUserId,
          creditorUserId: b.creditorUserId,
          amountCents: b.amountCents,
          viewerRole: b.viewerRole,
          since: isoOrNull(b.since),
          members: b.members.map((m) => ({
            userId: m.userId,
            displayName: m.displayName,
            joinOrder: m.joinOrder,
            isCurrentUser: m.isCurrentUser,
            former: m.former,
            paidCents: m.paidCents,
            shareCents: m.shareCents,
            settlementsPaidCents: m.settlementsPaidCents,
            settlementsReceivedCents: m.settlementsReceivedCents,
            netCents: m.netCents,
          })),
        };
      },
    );

    app.get(
      '/households/:householdId/spending-by-member',
      {
        schema: {
          tags,
          summary: 'Gastos por pessoa',
          description:
            'Só despesas do casal, por quem pagou: KPIs, % do total, por categoria e mês a mês.',
          security: anyAuth,
          params: householdParamSchema,
          querystring: spendingByMemberQuerySchema,
          response: { 200: spendingByMemberSchema, ...errorResponses },
        },
      },
      async (request) => {
        const r = await deps.getHouseholdSpendingByMember.execute(
          requireScope(request),
          request.params.householdId,
          request.query,
        );
        return {
          householdId: r.householdId,
          from: r.from.toString(),
          to: r.to.toString(),
          period: periodDto(r.period),
          totalCents: r.totalCents,
          count: r.count,
          members: r.members.map((m) => ({
            userId: m.userId,
            displayName: m.displayName,
            joinOrder: m.joinOrder,
            isCurrentUser: m.isCurrentUser,
            former: m.former,
            paidCents: m.paidCents,
            share: m.share,
            count: m.count,
          })),
          byCategory: r.byCategory.map((c) => ({
            category: categoryRefDto(c.category),
            totalCents: c.totalCents,
            members: c.members,
          })),
          byMonth: r.byMonth.map((m) => ({
            month: m.month.toString(),
            totalCents: m.totalCents,
            members: m.members,
          })),
        };
      },
    );

    app.get(
      '/households/:householdId/settlements',
      {
        schema: {
          tags,
          summary: 'Acertos do casal',
          security: anyAuth,
          params: householdParamSchema,
          response: { 200: listSettlementsResponseSchema, ...errorResponses },
        },
      },
      async (request) => ({
        items: (
          await deps.listSettlements.execute(requireScope(request), request.params.householdId)
        ).map(settlementDto),
      }),
    );

    app.post(
      '/households/:householdId/settlements',
      {
        schema: {
          tags,
          summary: 'Registrar acerto',
          description: 'Transferência entre membros ativos: abate o saldo; não é gasto.',
          security: anyAuth,
          params: householdParamSchema,
          body: createSettlementBodySchema,
          response: { 201: settlementSchema, ...errorResponses },
        },
      },
      async (request, reply) =>
        reply
          .status(201)
          .send(
            settlementDto(
              await deps.registerSettlement.execute(
                requireScope(request),
                request.params.householdId,
                request.body,
              ),
            ),
          ),
    );

    app.delete(
      '/households/:householdId/settlements/:settlementId',
      {
        schema: {
          tags,
          summary: 'Excluir acerto',
          security: anyAuth,
          params: settlementParamSchema,
          response: { 204: z.null(), ...errorResponses },
        },
      },
      async (request, reply) => {
        await deps.deleteSettlement.execute(
          requireScope(request),
          request.params.householdId,
          request.params.settlementId,
        );
        return reply.status(204).send(null);
      },
    );

    app.post(
      '/households/:householdId/leave',
      {
        config: { sessionOnly: true },
        schema: {
          tags,
          summary: 'Sair do casal',
          description:
            'Arquiva a participação. Exige saldo zerado para quem sai; senão 409 com ' +
            '`meta: { amountCents, direction: you_owe|owed_to_you, counterpartUserId }`.',
          security: [{ sessionCookie: [] }],
          params: householdParamSchema,
          response: { 200: leaveHouseholdResponseSchema, ...errorResponses },
        },
      },
      async (request) => {
        const r = await deps.leaveHousehold.execute(
          requireScope(request),
          request.params.householdId,
        );
        return { householdId: request.params.householdId, archived: r.archived };
      },
    );

    return Promise.resolve();
  };
}
