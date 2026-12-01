import {
  avatarParamsSchema,
  avatarQuerySchema,
  avatarResponseSchema,
  createTokenBodySchema,
  createTokenResponseSchema,
  deleteAccountBodySchema,
  idParamSchema,
  listTokensResponseSchema,
  meResponseSchema,
  problemSchema,
  setAvatarBodySchema,
  setStartingBalanceBodySchema,
  startingBalanceResponseSchema,
  updateMeBodySchema,
} from '@repo/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { RateLimiter } from '../../application/ports/system.js';
import type { DeleteAccount } from '../../application/use-cases/account/delete-account.js';
import type { GetAvatar } from '../../application/use-cases/account/get-avatar.js';
import type { RemoveAvatar } from '../../application/use-cases/account/remove-avatar.js';
import type { SetAvatar } from '../../application/use-cases/account/set-avatar.js';
import type {
  DeleteStartingBalance,
  GetStartingBalance,
  SetStartingBalance,
} from '../../application/use-cases/balance-status/starting-balance.js';
import type { UpdateProfile } from '../../application/use-cases/account/update-profile.js';
import type { GetMe } from '../../application/use-cases/get-me.js';
import type { CreatePersonalToken } from '../../application/use-cases/tokens/create-personal-token.js';
import type { ListPersonalTokens } from '../../application/use-cases/tokens/list-personal-tokens.js';
import type { RevokePersonalToken } from '../../application/use-cases/tokens/revoke-personal-token.js';
import { avatarUrlFor, meDto, startingBalanceDto, tokenDto } from './dto.js';
import { anyAuth, errorResponses, sessionAuth } from './route-helpers.js';
import { enforceRateLimit, requireScope } from './security.js';

const toDto = meDto;

export interface MeRoutesDeps {
  readonly getMe: GetMe;
  readonly updateProfile: UpdateProfile;
  readonly deleteAccount: DeleteAccount;
  readonly createToken: CreatePersonalToken;
  readonly listTokens: ListPersonalTokens;
  readonly revokeToken: RevokePersonalToken;
  readonly getStartingBalance: GetStartingBalance;
  readonly setStartingBalance: SetStartingBalance;
  readonly deleteStartingBalance: DeleteStartingBalance;
  readonly setAvatar: SetAvatar;
  readonly removeAvatar: RemoveAvatar;
  readonly getAvatar: GetAvatar;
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

    // ─── Ponto de partida do status financeiro (ADR 0028) — Preferências ──────────────
    app.get(
      '/me/starting-balance',
      {
        schema: {
          tags: ['Preferências'],
          summary: 'Ponto de partida do saldo (status financeiro)',
          description:
            'Só do usuário logado; `startingBalance: null` = não definido (o status começa em ' +
            'zero no primeiro lançamento pessoal).',
          security: anyAuth,
          response: { 200: startingBalanceResponseSchema, ...errorResponses },
        },
      },
      async (request) => {
        const sb = await deps.getStartingBalance.execute(requireScope(request));
        return { startingBalance: sb ? startingBalanceDto(sb) : null };
      },
    );

    app.put(
      '/me/starting-balance',
      {
        config: { sessionOnly: true },
        schema: {
          tags: ['Preferências'],
          summary: 'Definir ponto de partida',
          description:
            'Cria ou substitui (no máximo um por usuário). `date` até hoje (São Paulo): o valor ' +
            'vale para o **fim** desse dia — lançamentos com data ≤ `date` deixam de contar no ' +
            'status e o acumulado começa em `amountCents` (com sinal: negativo = "estava ' +
            'devendo"). |valor| ≤ R$ 100 milhões. Só com sessão do navegador (pelo Claude: tool ' +
            'MCP `set_starting_balance`, com permissão de escrita).',
          security: sessionAuth,
          body: setStartingBalanceBodySchema,
          response: { 200: startingBalanceResponseSchema, ...errorResponses },
        },
      },
      async (request) => {
        const sb = await deps.setStartingBalance.execute(requireScope(request), request.body);
        return { startingBalance: startingBalanceDto(sb) };
      },
    );

    app.delete(
      '/me/starting-balance',
      {
        config: { sessionOnly: true },
        schema: {
          tags: ['Preferências'],
          summary: 'Remover ponto de partida',
          description:
            'Idempotente (204 mesmo sem ponto de partida). Só com sessão do navegador (pelo ' +
            'Claude: tool MCP `clear_starting_balance`).',
          security: sessionAuth,
          response: { 204: z.null(), ...errorResponses },
        },
      },
      async (request, reply) => {
        await deps.deleteStartingBalance.execute(requireScope(request));
        return reply.status(204).send(null);
      },
    );

    // ─── Foto de perfil (migração 0015) — trocar/remover só com sessão ────────────────
    app.put(
      '/me/avatar',
      {
        config: { sessionOnly: true },
        schema: {
          tags: ['Preferências'],
          summary: 'Trocar a foto de perfil',
          description:
            'Corpo JSON `{ "image": "<base64 sem o prefixo data:>" }`. A imagem decodificada ' +
            'tem de ser JPEG, PNG ou WebP (tipo detectado pelos primeiros bytes; o nome/tipo do ' +
            'cliente é ignorado — SVG e outros → 422) com até 100 KB (maior → 422; corpo acima ' +
            'de 256 KB → 413). Substitui a anterior e devolve a URL nova (`?v=` muda a cada ' +
            'troca). Só com sessão do navegador (token pessoal/OAuth → 403; sem tool MCP).',
          security: sessionAuth,
          body: setAvatarBodySchema,
          response: { 200: avatarResponseSchema, ...errorResponses, 413: problemSchema },
        },
      },
      async (request) => {
        const scope = requireScope(request);
        const bytes = Buffer.from(request.body.image, 'base64');
        const avatar = await deps.setAvatar.execute(scope, new Uint8Array(bytes));
        return { avatarUrl: avatarUrlFor(scope.userId, avatar.props.updatedAt) };
      },
    );

    app.delete(
      '/me/avatar',
      {
        config: { sessionOnly: true },
        schema: {
          tags: ['Preferências'],
          summary: 'Remover a foto de perfil',
          description: 'Idempotente (204 mesmo sem foto). Só com sessão do navegador.',
          security: sessionAuth,
          response: { 204: z.null(), ...errorResponses },
        },
      },
      async (request, reply) => {
        await deps.removeAvatar.execute(requireScope(request));
        return reply.status(204).send(null);
      },
    );

    app.get(
      '/users/:id/avatar',
      {
        schema: {
          tags: ['Preferências'],
          summary: 'Foto de perfil (bytes)',
          description:
            'Responde a imagem (`Content-Type` gravado: image/jpeg, image/png ou image/webp) ' +
            'com `X-Content-Type-Options: nosniff`, `Content-Disposition: inline` e ' +
            "`Content-Security-Policy: default-src 'none'; sandbox`. Visível só ao próprio " +
            'usuário e a membro **ativo** do mesmo casal; qualquer outro caso (inexistente, ' +
            'estranho, ex-membro) → 404 igual. `v` = versão da URL do `avatarUrl`: quando bate ' +
            'com a foto atual, `Cache-Control: private, max-age=31536000, immutable`; senão ' +
            '`private, no-cache`. Sessão ou token pessoal (inclusive só leitura).',
          security: anyAuth,
          params: avatarParamsSchema,
          querystring: avatarQuerySchema,
          response: {
            200: z.unknown().describe('Bytes da imagem (image/jpeg, image/png ou image/webp)'),
            ...errorResponses,
          },
        },
      },
      async (request, reply) => {
        const avatar = await deps.getAvatar.execute(requireScope(request), request.params.id);
        const current = request.query.v === String(avatar.version);
        const body = Buffer.from(
          avatar.props.content.buffer,
          avatar.props.content.byteOffset,
          avatar.props.content.byteLength,
        );
        return reply
          .header('content-type', avatar.props.mimeType)
          .header('x-content-type-options', 'nosniff')
          .header('content-disposition', 'inline')
          .header('content-security-policy', "default-src 'none'; sandbox")
          .header(
            'cache-control',
            current ? 'private, max-age=31536000, immutable' : 'private, no-cache',
          )
          .send(body);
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
