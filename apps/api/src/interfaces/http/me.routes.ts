import {
  createTokenBodySchema,
  createTokenResponseSchema,
  deleteAccountBodySchema,
  idParamSchema,
  listTokensResponseSchema,
  meResponseSchema,
  updateMeBodySchema,
  type MeResponse,
} from '@repo/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { RateLimiter } from '../../application/ports/system.js';
import type { DeleteAccount } from '../../application/use-cases/account/delete-account.js';
import type { UpdateProfile } from '../../application/use-cases/account/update-profile.js';
import type { GetMe, MeView } from '../../application/use-cases/get-me.js';
import type { CreatePersonalToken } from '../../application/use-cases/tokens/create-personal-token.js';
import type { ListPersonalTokens } from '../../application/use-cases/tokens/list-personal-tokens.js';
import type { RevokePersonalToken } from '../../application/use-cases/tokens/revoke-personal-token.js';
import { memberDto, tokenDto } from './dto.js';
import { anyAuth, errorResponses, sessionAuth } from './route-helpers.js';
import { enforceRateLimit, requireScope } from './security.js';

function toDto(view: MeView): MeResponse {
  return {
    id: view.id,
    email: view.email,
    displayName: view.displayName,
    households: view.households.map((h) => ({
      id: h.id,
      name: h.name,
      role: h.role,
      members: h.members.map(memberDto),
    })),
  };
}

export interface MeRoutesDeps {
  readonly getMe: GetMe;
  readonly updateProfile: UpdateProfile;
  readonly deleteAccount: DeleteAccount;
  readonly createToken: CreatePersonalToken;
  readonly listTokens: ListPersonalTokens;
  readonly revokeToken: RevokePersonalToken;
  readonly rateLimiter: RateLimiter;
}

/** Criação de token pessoal: 10 por hora por usuário (skill auth-security). */
export const TOKEN_CREATE_RULE = { windowSeconds: 60 * 60, max: 10 } as const;

export function meRoutes(deps: MeRoutesDeps): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/me',
      {
        schema: {
          tags: ['Conta'],
          summary: 'Usuário da sessão',
          description:
            'Nome de exibição (saudação), e-mail e casais com membros na ordem de entrada. ' +
            '`joinOrder` define a cor fixa do membro; `isCurrentUser` indica "Você"; ' +
            '`former` marca ex-membros.',
          security: anyAuth,
          response: { 200: meResponseSchema, 401: errorResponses[401] },
        },
      },
      async (request) => toDto(await deps.getMe.execute(requireScope(request))),
    );

    app.patch(
      '/me',
      {
        config: { sessionOnly: true },
        schema: {
          tags: ['Conta'],
          summary: 'Atualizar perfil',
          security: sessionAuth,
          body: updateMeBodySchema,
          response: { 200: meResponseSchema, ...errorResponses },
        },
      },
      async (request) => {
        const scope = requireScope(request);
        await deps.updateProfile.execute(scope, request.body);
        return toDto(await deps.getMe.execute(scope));
      },
    );

    app.delete(
      '/me',
      {
        config: { sessionOnly: true },
        schema: {
          tags: ['Conta'],
          summary: 'Excluir conta',
          description:
            'Confirmação: o e-mail da conta. Exige ter saído de todos os casais (senão 409 com ' +
            '`meta.households`). Apaga os dados pessoais e anonimiza o usuário ("Ex-membro").',
          security: sessionAuth,
          body: deleteAccountBodySchema,
          response: { 204: z.null(), ...errorResponses },
        },
      },
      async (request, reply) => {
        await deps.deleteAccount.execute(requireScope(request), request.body);
        // Sessões já foram apagadas no banco; limpa também o cookie do navegador.
        void reply.header('set-cookie', [
          'financas.session_token=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax',
          '__Secure-financas.session_token=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
        ]);
        return reply.status(204).send(null);
      },
    );

    // ─── Tokens pessoais (ADR 0005) — só com sessão do navegador ──────────────────────
    app.get(
      '/tokens',
      {
        config: { sessionOnly: true },
        schema: {
          tags: ['Tokens'],
          summary: 'Tokens pessoais',
          security: sessionAuth,
          response: { 200: listTokensResponseSchema, ...errorResponses },
        },
      },
      async (request) => ({
        items: (await deps.listTokens.execute(requireScope(request))).map(tokenDto),
      }),
    );

    app.post(
      '/tokens',
      {
        config: { sessionOnly: true },
        schema: {
          tags: ['Tokens'],
          summary: 'Criar token pessoal',
          description:
            'Para o Claude Code/Desktop (`Authorization: Bearer fin_pat_…`). O segredo aparece ' +
            'só nesta resposta.',
          security: sessionAuth,
          body: createTokenBodySchema,
          response: { 201: createTokenResponseSchema, ...errorResponses },
        },
      },
      async (request, reply) => {
        const scope = requireScope(request);
        await enforceRateLimit(deps.rateLimiter, `token-create:${scope.userId}`, TOKEN_CREATE_RULE);
        const { token, secret } = await deps.createToken.execute(scope, request.body);
        return reply.status(201).send({ ...tokenDto(token), token: secret });
      },
    );

    app.delete(
      '/tokens/:id',
      {
        config: { sessionOnly: true },
        schema: {
          tags: ['Tokens'],
          summary: 'Revogar token pessoal',
          security: sessionAuth,
          params: idParamSchema,
          response: { 204: z.null(), ...errorResponses },
        },
      },
      async (request, reply) => {
        await deps.revokeToken.execute(requireScope(request), request.params.id);
        return reply.status(204).send(null);
      },
    );

    return Promise.resolve();
  };
}
