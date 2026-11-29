import { McpUserError } from '@repo/mcp';
import { describe, expect, it } from 'vitest';
import type {
  OAuthAccessTokenRecord,
  OAuthConnection,
  OAuthConnectionRepository,
} from '../../src/application/ports/repositories.js';
import { AuthenticateOAuthToken } from '../../src/application/use-cases/oauth/authenticate-oauth-token.js';
import { ListOAuthConnections } from '../../src/application/use-cases/oauth/list-oauth-connections.js';
import { RevokeOAuthConnection } from '../../src/application/use-cases/oauth/revoke-oauth-connection.js';
import { Category } from '../../src/domain/category.js';
import { ConflictError, NotFoundError, ValidationError } from '../../src/domain/errors.js';
import {
  classifyRedirectUri,
  isAllowedClientMetadataUrl,
  toTokenScopes,
} from '../../src/domain/oauth.js';
import { cryptoSecrets } from '../../src/infra/system.js';
import {
  createFinanceBackend,
  type McpUseCases,
} from '../../src/interfaces/mcp/finance-backend.js';

const RESOURCE = 'https://financas.example/mcp';
const NOW = new Date('2026-11-24T15:00:00Z');
const clock = { now: () => NOW };
const USER = '01900000-0000-7000-8000-0000000000a1';

describe('domínio OAuth', () => {
  it('redirect URIs aceitas no registro: callback do Claude ou loopback http', () => {
    expect(classifyRedirectUri('https://claude.ai/api/mcp/auth_callback')).toEqual({
      host: 'claude.ai',
      kind: 'claude',
    });
    expect(classifyRedirectUri('http://localhost:3118/callback')).toEqual({
      host: 'localhost:3118',
      kind: 'loopback',
    });
    expect(classifyRedirectUri('http://127.0.0.1:9/cb')?.kind).toBe('loopback');
    for (const bad of [
      'https://claude.ai/api/mcp/auth_callback?x=1',
      'https://claude.ai/api/mcp/auth_callback#f',
      'https://user:pw@claude.ai/api/mcp/auth_callback',
      'http://claude.ai/api/mcp/auth_callback',
      'https://localhost/callback',
      'https://evil.example/api/mcp/auth_callback',
      'claude.ai/api/mcp/auth_callback',
      'myapp://callback',
    ]) {
      expect(classifyRedirectUri(bad), bad).toBeNull();
    }
  });

  it('CIMD: só documentos HTTPS do Claude', () => {
    expect(isAllowedClientMetadataUrl('https://claude.ai/oauth/claude-code-client-metadata')).toBe(
      true,
    );
    for (const bad of [
      'http://claude.ai/oauth/x',
      'https://claude.ai/',
      'https://claude.ai:8443/oauth/x',
      'https://claude.ai/oauth/x?a=1',
      'https://claude.ai.evil.example/oauth/x',
      'https://evil.example/claude.ai',
      'https://u:p@claude.ai/oauth/x',
      'not a url',
    ]) {
      expect(isAllowedClientMetadataUrl(bad), bad).toBe(false);
    }
  });

  it('escopos OAuth → read/write', () => {
    expect(toTokenScopes(['mcp:read', 'mcp:write', 'offline_access'])).toEqual(['read', 'write']);
    expect(toTokenScopes(['mcp:read'])).toEqual(['read']);
    expect(toTokenScopes(['offline_access'])).toEqual([]);
  });
});

describe('AuthenticateOAuthToken', () => {
  const base: OAuthAccessTokenRecord = {
    id: 'tok-1',
    clientId: 'client-1',
    userId: USER,
    scopes: ['mcp:read', 'mcp:write', 'offline_access'],
    resources: [RESOURCE],
    expiresAt: new Date(NOW.getTime() + 60_000),
    revokedAt: null,
    sessionActive: true,
    clientDisabled: false,
    userDeleted: false,
  };
  const body = 'a'.repeat(32);
  const setup = (record: Partial<OAuthAccessTokenRecord> | null) => {
    const seen: string[] = [];
    const uc = new AuthenticateOAuthToken(
      {
        findAccessToken: (hash) => {
          seen.push(hash);
          return Promise.resolve(record === null ? null : { ...base, ...record });
        },
      },
      clock,
      cryptoSecrets,
      RESOURCE,
    );
    return { uc, seen };
  };

  it('válido → usuário, cliente e escopos; busca pelo SHA-256 (sem o prefixo)', async () => {
    const { uc, seen } = setup({});
    expect(await uc.execute(`fin_oat_${body}`)).toEqual({
      userId: USER,
      clientId: 'client-1',
      tokenId: 'tok-1',
      scopes: ['read', 'write'],
      expiresAt: Math.floor((NOW.getTime() + 60_000) / 1000),
    });
    expect(seen).toEqual([cryptoSecrets.sha256Hex(body)]);
  });

  it.each([
    ['expirado', { expiresAt: NOW }],
    ['revogado', { revokedAt: NOW }],
    ['outro recurso (audiência)', { resources: ['https://outro.example/mcp'] }],
    ['sem recurso', { resources: [] }],
    ['cliente desativado', { clientDisabled: true }],
    ['conta excluída', { userDeleted: true }],
    ['sessão de origem encerrada', { sessionActive: false }],
    ['sem usuário', { userId: null }],
  ] as const)('recusa: %s', async (_, patch) => {
    expect(await setup(patch).uc.execute(`fin_oat_${body}`)).toBeNull();
  });

  it('formato errado nem consulta o banco', async () => {
    const { uc, seen } = setup({});
    for (const raw of [
      body,
      'fin_pat_AAAAAAAA_x',
      'fin_oat_',
      'fin_oat_curto',
      `fin_oat_${'é'.repeat(20)}`,
    ]) {
      expect(await uc.execute(raw)).toBeNull();
    }
    expect(seen).toEqual([]);
    expect(await setup(null).uc.execute(`fin_oat_${body}`)).toBeNull();
  });
});

describe('conexões OAuth', () => {
  const connection: OAuthConnection = {
    id: 'c1',
    clientId: 'client-1',
    clientName: 'Claude',
    redirectUris: ['https://claude.ai/api/mcp/auth_callback'],
    scopes: ['mcp:read'],
    connectedAt: NOW,
    lastUsedAt: null,
  };
  const repo = (): OAuthConnectionRepository & { revoked: string[] } => {
    const revoked: string[] = [];
    return {
      revoked,
      listForUser: (userId) => Promise.resolve(userId === USER ? [connection] : []),
      revoke: (userId, id) => {
        if (userId !== USER || id !== 'c1') return Promise.resolve(false);
        revoked.push(id);
        return Promise.resolve(true);
      },
    };
  };
  const scope = { userId: USER, householdIds: [] };

  it('lista só as do usuário do scope', async () => {
    const r = repo();
    expect(await new ListOAuthConnections(r).execute(scope)).toEqual([connection]);
    expect(
      await new ListOAuthConnections(r).execute({ userId: 'outro', householdIds: [] }),
    ).toEqual([]);
  });

  it('revogar de outro usuário (ou inexistente) → 404', async () => {
    const r = repo();
    await new RevokeOAuthConnection(r).execute(scope, 'c1');
    expect(r.revoked).toEqual(['c1']);
    await expect(
      new RevokeOAuthConnection(r).execute({ userId: 'outro', householdIds: [] }, 'c1'),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('adaptador MCP → casos de uso', () => {
  const failing = (error: Error) => ({ execute: () => Promise.reject(error) });
  const useCases = (overrides: Partial<Record<keyof McpUseCases, unknown>>) =>
    overrides as unknown as McpUseCases;
  const scope = { userId: USER, householdIds: [] };

  it('valida a entrada com o schema compartilhado antes do caso de uso', async () => {
    let called = false;
    const backend = createFinanceBackend(
      useCases({
        createTransaction: {
          execute: () => {
            called = true;
            return Promise.resolve([]);
          },
        },
      }),
      scope,
    );
    const error = await backend
      .createTransaction({
        context: 'personal',
        type: 'expense',
        amountCents: 45.5,
        categoryId: '01900000-0000-7000-8000-000000000001',
        occurredOn: '2026-11-24',
        description: 'x',
        bank: 'nubank' as const,
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(McpUserError);
    expect((error as McpUserError).issues[0]?.field).toBe('amount_cents');
    expect(called).toBe(false);
  });

  it('erros de domínio viram McpUserError com campos no vocabulário das tools', async () => {
    const backend = createFinanceBackend(
      useCases({
        getTransaction: failing(new NotFoundError('Lançamento')),
        updateTransaction: failing(
          ValidationError.field('paidByUserId', 'Quem pagou precisa ser membro ativo'),
        ),
      }),
      scope,
    );
    const notFound = await backend.getTransaction('x').catch((e: unknown) => e);
    expect(notFound).toBeInstanceOf(McpUserError);
    expect((notFound as Error).message).toContain('Lançamento não encontrado');
    const invalid = (await backend
      .updateTransaction('x', { description: 'y' })
      .catch((e: unknown) => e)) as McpUserError;
    expect(invalid.issues).toEqual([
      { field: 'paid_by', message: 'Quem pagou precisa ser membro ativo' },
    ]);
  });

  it('categorias: criação sempre pessoal e sem cor; nome repetido → created false', async () => {
    const calls: unknown[] = [];
    const existing = Category.create({
      id: '01900000-0000-7000-8000-0000000000c1',
      context: { kind: 'personal', ownerId: USER },
      kind: 'expense',
      systemKey: null,
      name: 'Card Games',
      aliases: [],
      colorIndex: 3,
    });
    const backend = createFinanceBackend(
      useCases({
        createCategory: {
          execute: (_s: unknown, input: { name: string }) => {
            calls.push(input);
            return input.name.toLowerCase() === 'card games'
              ? Promise.reject(new ConflictError('dup', undefined, 'category_name_taken'))
              : Promise.resolve(existing.update({ name: input.name }));
          },
        },
        listCategories: { execute: () => Promise.resolve([existing]) },
        deleteCategory: failing(
          new ConflictError('tem lançamentos', undefined, 'category_has_transactions'),
        ),
        updateCategory: failing(new NotFoundError('Categoria')),
      }),
      scope,
    );
    const dup = await backend.createCategory({ kind: 'expense', name: 'CARD GAMES' });
    expect(dup).toMatchObject({ created: false, existing: { name: 'Card Games' } });
    const ok = await backend.createCategory({ kind: 'expense', name: 'Bike' });
    expect(ok).toMatchObject({ created: true, category: { name: 'Bike' } });
    expect(calls[1]).toEqual({
      context: 'personal',
      kind: 'expense',
      name: 'Bike',
      aliases: undefined,
    });
    const del = (await backend.deleteCategory('x').catch((e: unknown) => e)) as Error;
    expect(del).toBeInstanceOf(McpUserError);
    expect(del.message).toContain('tem lançamentos, então não pode ser excluída');
    const upd = (await backend
      .updateCategory('x', { name: 'y' })
      .catch((e: unknown) => e)) as Error;
    expect(upd.message).toContain('Categoria não encontrada entre as suas categorias pessoais');
  });

  it('erro inesperado sobe como está (a tool responde genérico e loga só o tipo)', async () => {
    const boom = new Error('falha de conexão');
    const backend = createFinanceBackend(useCases({ getMe: failing(boom) }), scope);
    await expect(backend.me()).rejects.toBe(boom);
  });
});
