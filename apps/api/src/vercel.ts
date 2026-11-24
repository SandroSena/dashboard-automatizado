/**
 * Entrada da API como Vercel Function (Node, Fluid compute) — ADR 0020.
 *
 * Empacotado por `scripts/bundle-vercel.ts` em `dist/vercel/handler.mjs` e reexportado por
 * `api/index.mjs` (raiz do repositório). A Vercel encaminha `/api/*`, `/mcp` e `/.well-known/*`
 * para esta função (rewrites em `vercel.json`); o `req.url` original chega intacto ao Fastify.
 *
 * Uma instância do Fastify (e um pool do pg) por instância da função: criada na primeira
 * requisição e reaproveitada pelas seguintes (Fluid compute atende várias ao mesmo tempo).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { attachDatabasePool } from '@vercel/functions';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createDb } from './infra/db/client.js';

export type NodeHandler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

/**
 * Padrões seguros para a Vercel, sem sobrescrever o que estiver definido:
 * - `NODE_ENV=production` (cookies `__Secure-`, sem OpenAPI nem stack). Não defina NODE_ENV
 *   nas variáveis do projeto: no build isso faria o install pular as devDependencies.
 * - `TRUST_PROXY=true`: a Vercel sobrescreve `X-Forwarded-For` com o IP real do cliente
 *   (não repassa valores enviados pelo cliente), então o rate limit usa o IP correto.
 * - `DB_POOL_MAX=5`: conexões por instância (o pooler do Neon multiplexa).
 * - Preview sem `BETTER_AUTH_URL`: usa a URL do próprio deployment (`VERCEL_URL`). Em
 *   produção `BETTER_AUTH_URL` é obrigatória (origem confiável explícita).
 */
export function withVercelDefaults(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = { ...env };
  out.NODE_ENV ??= 'production';
  out.TRUST_PROXY ??= 'true';
  out.DB_POOL_MAX ??= '5';
  if (!out.BETTER_AUTH_URL && out.VERCEL_ENV === 'preview' && out.VERCEL_URL) {
    out.BETTER_AUTH_URL = `https://${out.VERCEL_URL}`;
  }
  return out;
}

export interface VercelHandlerOptions {
  /** Ambiente (padrão: `process.env`). */
  readonly env?: NodeJS.ProcessEnv;
}

function sendStartupFailure(res: ServerResponse): void {
  if (res.headersSent) return;
  res.statusCode = 500;
  res.setHeader('content-type', 'application/problem+json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(
    JSON.stringify({
      type: 'urn:financas:problem:internal',
      title: 'Erro interno',
      status: 500,
      code: 'internal',
    }),
  );
}

export function createVercelHandler(options: VercelHandlerOptions = {}): NodeHandler {
  let ready: Promise<FastifyInstance> | undefined;

  const init = async (): Promise<FastifyInstance> => {
    const config = loadConfig(withVercelDefaults(options.env ?? process.env));
    const handle = createDb(config.databaseUrl, { max: config.dbPoolMax });
    // Libera conexões ociosas antes de a instância ser suspensa (Fluid compute).
    attachDatabasePool(handle.pool);
    const { server } = buildApp({ config, db: handle.db });
    server.addHook('onClose', () => handle.close());
    await server.ready();
    return server;
  };

  return async (req, res) => {
    let server: FastifyInstance;
    try {
      ready ??= init();
      server = await ready;
    } catch (err) {
      // Configuração inválida etc.: loga sem segredos (a mensagem lista só nomes de variáveis)
      // e tenta de novo na próxima requisição.
      ready = undefined;
      console.error('Falha ao iniciar a API:', err instanceof Error ? err.message : err);
      sendStartupFailure(res);
      return;
    }
    await new Promise<void>((resolve) => {
      res.once('finish', resolve);
      res.once('close', resolve);
      server.server.emit('request', req, res);
    });
  };
}

export default createVercelHandler();
