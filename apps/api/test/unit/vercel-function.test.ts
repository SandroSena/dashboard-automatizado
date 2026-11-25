/**
 * Deploy na Vercel (ADR 0020), sem rede e sem banco:
 * 1. o bundle da função (`pnpm build:vercel`) importa e responde via `api/index.mjs`;
 * 2. o roteamento do `vercel.json` (convertido pela biblioteca oficial da Vercel) manda /api/*,
 *    /mcp e /.well-known/* para a função e as rotas da SPA para o index.html;
 * 3. padrões de produção (cookies `__Secure-`, trustProxy, preview) e falha de inicialização.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getTransformedRoutes, isHandler, type Route } from '@vercel/routing-utils';
import { inject as lmrInject, type InjectOptions } from 'light-my-request';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { bundleVercel, cleanupOutFile } from '../../scripts/bundle-vercel.js';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { createDb } from '../../src/infra/db/client.js';
import { assertProductionUrls } from '../../src/infra/db/production-guard.js';
import { withVercelDefaults, type NodeHandler } from '../../src/vercel.js';
import { scheduleDispatch } from '../support/schedule.js';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));

const ENV = {
  // O pool do pg só conecta na primeira consulta; estas rotas não consultam o banco.
  DATABASE_URL: 'postgres://x:x@127.0.0.1:1/none',
  BETTER_AUTH_SECRET: 'vercel-test-secret-vercel-test-secret-0123',
  BETTER_AUTH_URL: 'https://financas.example',
  LOG_LEVEL: 'silent',
};

interface BundleModule {
  default: NodeHandler;
  createVercelHandler: (options?: { env?: NodeJS.ProcessEnv }) => NodeHandler;
}

// ── Roteamento da Vercel (simulado a partir das rotas que a própria Vercel gera) ──────────

interface VercelJson {
  rewrites: Parameters<typeof getTransformedRoutes>[0]['rewrites'];
  headers: Parameters<typeof getTransformedRoutes>[0]['headers'];
  functions: Record<string, { maxDuration?: number; experimentalTriggers?: { type: string }[] }>;
  schedules?: Record<string, Record<string, unknown>>;
  regions: string[];
  outputDirectory: string;
}

const vercelJson = JSON.parse(readFileSync(`${ROOT}vercel.json`, 'utf8')) as VercelJson;
const transformed = getTransformedRoutes({
  rewrites: vercelJson.rewrites,
  headers: vercelJson.headers,
});
const routes: Route[] = transformed.routes ?? [];

/** Arquivos que existiriam no deployment: saída do Vite + a função `api/index.mjs` (= `/api`). */
const STATIC_FILES = new Set(['/index.html', '/assets/index-abc123.js']);
const FUNCTIONS = new Set(['/api']);

type Resolved =
  | { kind: 'static'; file: string; headers: Record<string, string> }
  | { kind: 'function'; headers: Record<string, string> }
  | { kind: 'not_found'; headers: Record<string, string> };

function resolveRoute(path: string): Resolved {
  const headers: Record<string, string> = {};
  const hit = (target: string): Resolved | undefined => {
    if (STATIC_FILES.has(target)) return { kind: 'static', file: target, headers };
    if (FUNCTIONS.has(target)) return { kind: 'function', headers };
    return undefined;
  };
  for (const route of routes) {
    if (isHandler(route)) {
      // `handle` é interno da Vercel (não vai no vercel.json); aqui só lemos as rotas geradas.
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      if (route.handle === 'filesystem') {
        const found = hit(path);
        if (found) return found;
      }
      continue;
    }
    if (!new RegExp(route.src).test(path)) continue;
    if (route.headers) Object.assign(headers, route.headers);
    if (route.dest) return hit(route.dest) ?? { kind: 'not_found', headers };
  }
  return { kind: 'not_found', headers };
}

describe('vercel.json', () => {
  it('é válido para a Vercel e fixa a função em São Paulo', () => {
    expect(transformed.error).toBeNull();
    expect(vercelJson.regions).toEqual(['gru1']);
    expect(Object.keys(vercelJson.functions)).toEqual(['api/index.mjs', 'api/cleanup.mjs']);
    expect(vercelJson.outputDirectory).toBe('apps/web/dist');
  });

  it.each(['/', '/entrar', '/criar-conta', '/preferencias', '/convite', '/a/b/c'])(
    'rota da SPA %s → index.html com CSP',
    (path) => {
      const r = resolveRoute(path);
      expect(r).toMatchObject({ kind: 'static', file: '/index.html' });
      expect(r.headers['Content-Security-Policy']).toContain("frame-ancestors 'none'");
      expect(r.headers['X-Frame-Options']).toBe('DENY');
    },
  );

  it.each([
    '/api',
    '/api/health',
    '/api/auth/sign-in/email',
    '/api/households/1/balance',
    '/mcp',
    '/.well-known/oauth-protected-resource',
  ])('%s → função da API (sem CSP da SPA)', (path) => {
    const r = resolveRoute(path);
    expect(r.kind).toBe('function');
    expect(r.headers['Content-Security-Policy']).toBeUndefined();
    expect(r.headers['X-Content-Type-Options']).toBe('nosniff');
  });

  it('respostas da API não são cacheadas; assets são imutáveis', () => {
    expect(resolveRoute('/api/me').headers['Cache-Control']).toBe('no-store');
    const asset = resolveRoute('/assets/index-abc123.js');
    expect(asset).toMatchObject({ kind: 'static', file: '/assets/index-abc123.js' });
    expect(asset.headers['Cache-Control']).toContain('immutable');
  });

  it('limpeza: função privada com gatilho schedule/v1beta e agendamento diário em São Paulo', () => {
    expect(vercelJson.functions['api/cleanup.mjs']).toEqual({
      maxDuration: 60,
      experimentalTriggers: [{ type: 'schedule/v1beta' }],
    });
    expect(vercelJson.functions['api/index.mjs']?.experimentalTriggers).toBeUndefined();
    // Alvo `function` (saída da função, sem extensão), sem `path` público nem jitter (Hobby).
    expect(vercelJson.schedules).toEqual({
      'cleanup-expired': {
        schedule: '0 6 * * *',
        timezone: 'America/Sao_Paulo',
        function: 'api/cleanup',
      },
    });
    expect(JSON.stringify(vercelJson.rewrites)).not.toContain('cleanup');
    expect(JSON.stringify(vercelJson)).not.toContain('crons');
  });

  it('asset inexistente → 404 (não cai na SPA)', () => {
    expect(resolveRoute('/assets/sumiu.js').kind).toBe('not_found');
  });
});

/** Simula a invocação da função (o runtime da Vercel chama o handler com req/res do Node). */
function inject(handler: NodeHandler, options: InjectOptions) {
  return lmrInject((req, res) => {
    void handler(req, res);
  }, options);
}

// ── Bundle da função ──────────────────────────────────────────────────────────────────────

describe('função api/index.mjs (bundle)', () => {
  let entry: { default: unknown };
  let bundle: BundleModule;
  let handler: NodeHandler;

  beforeAll(async () => {
    const file = await bundleVercel();
    bundle = (await import(pathToFileURL(file).href)) as BundleModule;
    entry = (await import(pathToFileURL(`${ROOT}api/index.mjs`).href)) as { default: unknown };
    handler = bundle.createVercelHandler({ env: ENV });
  }, 60_000);

  it('api/index.mjs reexporta o handler do bundle', () => {
    expect(typeof entry.default).toBe('function');
    expect(entry.default).toBe(bundle.default);
  });

  it('GET /api/health → 200 com headers de segurança', async () => {
    const res = await inject(handler, { method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toBeDefined();
  });

  it('produção: sem OpenAPI público', async () => {
    const res = await inject(handler, { method: 'GET', url: '/api/openapi.json' });
    expect(res.statusCode).toBe(404);
  });

  it('GET /api/me sem sessão → 401 problem+json', async () => {
    const res = await inject(handler, { method: 'GET', url: '/api/me' });
    expect(res.statusCode).toBe(401);
    expect(res.headers['content-type']).toContain('application/problem+json');
  });

  it('mutação de outra origem → 403 antes do banco', async () => {
    const res = await inject(handler, {
      method: 'POST',
      url: '/api/households',
      headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
      payload: '{}',
    });
    expect(res.statusCode).toBe(403);
  });

  it('/mcp sem token → 401 com WWW-Authenticate apontando o resource metadata (inicia o OAuth)', async () => {
    const res = await inject(handler, { method: 'POST', url: '/mcp', payload: {} });
    expect(res.statusCode).toBe(401);
    expect(res.headers['www-authenticate']).toContain(
      'resource_metadata="https://financas.example/.well-known/oauth-protected-resource/mcp"',
    );
  });

  it('/.well-known/oauth-protected-resource/mcp → documento RFC 9728 da função', async () => {
    const res = await inject(handler, {
      method: 'GET',
      url: '/.well-known/oauth-protected-resource/mcp',
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      resource: 'https://financas.example/mcp',
      authorization_servers: ['https://financas.example/api/auth'],
    });
  });

  it('configuração inválida → 500 genérico, sem detalhes, e tenta de novo depois', async () => {
    const broken = bundle.createVercelHandler({ env: { LOG_LEVEL: 'silent' } });
    const original = console.error;
    console.error = () => undefined;
    try {
      for (let i = 0; i < 2; i++) {
        const res = await inject(broken, { method: 'GET', url: '/api/health' });
        expect(res.statusCode).toBe(500);
        expect(res.json()).toEqual({
          type: 'urn:financas:problem:internal',
          title: 'Erro interno',
          status: 500,
          code: 'internal',
        });
        expect(res.body).not.toContain('DATABASE_URL');
      }
    } finally {
      console.error = original;
    }
  });
});

describe('função api/cleanup.mjs (bundle)', () => {
  type ScheduleHandler = (request: Request) => Promise<Response>;
  let entry: { POST?: unknown; default?: unknown };
  let bundle: { POST: ScheduleHandler; createCleanupHandler: unknown };

  beforeAll(async () => {
    await bundleVercel();
    bundle = (await import(pathToFileURL(cleanupOutFile).href)) as typeof bundle;
    entry = (await import(pathToFileURL(`${ROOT}api/cleanup.mjs`).href)) as typeof entry;
  }, 60_000);

  it('api/cleanup.mjs reexporta só o POST do bundle (handler web do agendador)', () => {
    expect(typeof entry.POST).toBe('function');
    expect(entry.POST).toBe(bundle.POST);
    expect(entry.default).toBeUndefined();
    expect(Object.keys(entry)).toEqual(['POST']);
  });

  it('bundle autocontido: não importa o handler da API', () => {
    const code = readFileSync(cleanupOutFile, 'utf8');
    expect(code).toContain('@vercel/schedules');
    expect(code).not.toContain('handler.mjs');
    expect(code).not.toContain('fastify');
  });

  it('chamada que não é disparo do agendador → 400', async () => {
    const res = await bundle.POST(new Request('https://x.example/api/cleanup', { method: 'POST' }));
    expect(res.status).toBe(400);
  });

  it('disparo válido sem DATABASE_URL → erro (falha visível no painel), sem segredos no log', async () => {
    const saved = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await expect(bundle.POST(scheduleDispatch())).rejects.toThrow(/DATABASE_URL/);
      expect(spy).toHaveBeenCalledOnce();
    } finally {
      spy.mockRestore();
      if (saved !== undefined) process.env.DATABASE_URL = saved;
    }
  });
});

// ── Padrões de produção ───────────────────────────────────────────────────────────────────

describe('withVercelDefaults', () => {
  it('produção, trustProxy e pool pequeno sem sobrescrever o que foi definido', () => {
    expect(withVercelDefaults({})).toMatchObject({
      NODE_ENV: 'production',
      TRUST_PROXY: 'true',
      DB_POOL_MAX: '5',
    });
    expect(withVercelDefaults({ TRUST_PROXY: 'false', DB_POOL_MAX: '2' })).toMatchObject({
      TRUST_PROXY: 'false',
      DB_POOL_MAX: '2',
    });
  });

  it('preview sem BETTER_AUTH_URL usa a URL do deployment; produção não inventa origem', () => {
    expect(
      withVercelDefaults({ VERCEL_ENV: 'preview', VERCEL_URL: 'app-abc.vercel.app' })
        .BETTER_AUTH_URL,
    ).toBe('https://app-abc.vercel.app');
    expect(
      withVercelDefaults({ VERCEL_ENV: 'production', VERCEL_URL: 'app-abc.vercel.app' })
        .BETTER_AUTH_URL,
    ).toBeUndefined();
    expect(
      withVercelDefaults({
        VERCEL_ENV: 'preview',
        VERCEL_URL: 'app-abc.vercel.app',
        BETTER_AUTH_URL: 'https://fixo.example',
      }).BETTER_AUTH_URL,
    ).toBe('https://fixo.example');
  });

  it('produção: cookie de sessão com prefixo __Secure-, httpOnly, secure e sameSite=lax', async () => {
    const config = loadConfig(withVercelDefaults(ENV));
    expect(config.isProduction).toBe(true);
    expect(config.trustProxy).toBe(true);
    const handle = createDb(config.databaseUrl);
    const { server, auth } = buildApp({ config, db: handle.db });
    try {
      const ctx = await auth.$context;
      const session = ctx.authCookies.sessionToken;
      expect(session.name.startsWith('__Secure-financas.')).toBe(true);
      expect(session.attributes).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax' });
    } finally {
      await server.close();
      await handle.close();
    }
  });
});

describe('assertProductionUrls (db:*:prod)', () => {
  const strong = 'S3nh4-Forte-Do-Papel-Da-API-xyz';
  const ok = {
    DATABASE_URL_MIGRATOR:
      'postgres://neondb_owner:pw@ep-x-123.sa-east-1.aws.neon.tech/neondb?sslmode=require',
    DATABASE_URL: `postgres://financas_api:${strong}@ep-x-123-pooler.sa-east-1.aws.neon.tech/neondb?sslmode=require`,
  };

  it('aceita migrador direto + API com pooler, TLS e senha forte', () => {
    expect(() => {
      assertProductionUrls(ok);
    }).not.toThrow();
  });

  it.each([
    [
      { ...ok, DATABASE_URL_MIGRATOR: ok.DATABASE_URL_MIGRATOR.replace('-123.', '-123-pooler.') },
      /sem "-pooler"/,
    ],
    [{ ...ok, DATABASE_URL: ok.DATABASE_URL.replace('?sslmode=require', '') }, /sslmode/],
    [{ ...ok, DATABASE_URL: ok.DATABASE_URL.replace(strong, 'financas_api') }, /24 caracteres/],
    [
      {
        ...ok,
        DATABASE_URL_MIGRATOR: 'postgres://finance:finance@localhost:5432/finance?sslmode=require',
      },
      /local/,
    ],
    [{ DATABASE_URL: ok.DATABASE_URL }, /DATABASE_URL_MIGRATOR/],
  ])('recusa configuração perigosa (%#)', (env, message) => {
    expect(() => {
      assertProductionUrls(env);
    }).toThrow(message);
  });
});
