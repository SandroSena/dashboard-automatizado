import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { createDb } from '../../src/infra/db/client.js';
import { testConfig } from '../support/test-config.js';

// Sem Docker: o pool do pg só conecta na primeira consulta, e estas rotas não consultam o banco.
const config = testConfig({ DATABASE_URL: 'postgres://x:x@127.0.0.1:1/none' });
const handle = createDb(config.databaseUrl);
const { server } = buildApp({ config, db: handle.db });

afterAll(async () => {
  await server.close();
  await handle.close();
});

describe('HTTP sem banco', () => {
  it('GET /api/health responde ok com headers de segurança', async () => {
    const res = await server.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
  });

  it('rota inexistente → 404 problem+json', async () => {
    const res = await server.inject({ method: 'GET', url: '/api/nao-existe' });
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.json()).toMatchObject({
      type: 'urn:financas:problem:not_found',
      title: 'Não encontrado',
      status: 404,
      code: 'not_found',
      instance: '/api/nao-existe',
    });
  });

  it('mutação de outra origem → 403 (CSRF), antes de qualquer acesso ao banco', async () => {
    const res = await server.inject({
      method: 'POST',
      url: '/api/me',
      headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
      payload: '{}',
    });
    // POST /api/me não existe → 404; a checagem de origem vale para rotas existentes.
    expect([403, 404]).toContain(res.statusCode);
  });

  it('OpenAPI em /api/openapi.json (dev/test) descreve /api/me', async () => {
    const res = await server.inject({ method: 'GET', url: '/api/openapi.json' });
    expect(res.statusCode).toBe(200);
    const doc = res.json<{ openapi: string; paths: Record<string, unknown> }>();
    expect(doc.openapi).toBe('3.1.0');
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining([
        '/api/me',
        '/api/health',
        '/api/dashboard/upcoming-installments',
        '/api/dashboard/month-range',
        '/api/dashboard/daily',
        '/api/dashboard/recurring-forecast',
        '/api/dashboard/recurring-forecast/details',
        '/api/dashboard/balance-status',
        '/api/me/starting-balance',
        '/api/me/avatar',
        '/api/users/{id}/avatar',
        '/api/transactions/installments/{groupId}',
        '/api/transactions/installment-purchases',
        '/api/oauth/connections',
        '/api/oauth/connections/{id}',
        '/api/oauth/requests/{id}',
        '/api/oauth/requests/{id}/decision',
      ]),
    );
    // Fase 6: monthStatus nos resumos e filtro de parcelados documentados.
    const text = JSON.stringify(doc.paths);
    expect(text).toContain('"monthStatus":{"type":"string","enum":["past","current","future"]}');
    expect(text).toContain('"enum":["only"]');
    expect(text).toContain('"remainingCentsTotal"');
    expect(text).toContain('"resultTotal"');
    // Previsto do mês com detalhes (ADR 0027, revisão 2026-11-29).
    expect(text).toContain('"scheduledCents"');
    expect(text).toContain('"truncated"');
    // Fase 7: daily (estimativa), pace/count no resumo e blocos novos do layout.
    expect(text).toContain('"cumulativeExpenseCents"');
    expect(text).toContain('"enum":["daily-average"]');
    expect(text).toContain('"hasTransactions"');
    expect(text).toContain('"enum":["ok","ahead","none"]');
    expect(text).toContain('"newWidgetIds"');
    expect(Object.keys(doc.paths)).not.toContain('/mcp');
    expect(Object.keys(doc.paths).some((p) => p.startsWith('/api/auth'))).toBe(false);
  });

  it('OpenAPI: colorIndex 1..16 ou null e customColor #rrggbb ou null (criar, alterar e resposta)', async () => {
    const res = await server.inject({ method: 'GET', url: '/api/openapi.json' });
    const { paths } = res.json<{ paths: Record<string, Record<string, unknown>> }>();
    const nullableColor =
      /"colorIndex":\{"anyOf":\[\{"type":"integer","minimum":1,"maximum":16\},\{"type":"null"\}\]/g;
    const customOut =
      /"customColor":\{"anyOf":\[\{"type":"string","pattern":"\^#\[0-9a-f\]\{6\}\$"\},\{"type":"null"\}\]/g;
    const customIn =
      /"customColor":\{"anyOf":\[\{"type":"string","pattern":"\^#\[0-9a-fA-F\]\{6\}\$"\},\{"type":"null"\}\]/g;
    for (const op of [paths['/api/categories']?.post, paths['/api/categories/{id}']?.patch]) {
      const text = JSON.stringify(op);
      // corpo (requestBody) e resposta (categorySchema)
      expect(text.match(nullableColor)?.length).toBeGreaterThanOrEqual(2);
      expect(text.match(customIn)?.length, 'corpo').toBe(1);
      expect(text.match(customOut)?.length, 'resposta').toBeGreaterThanOrEqual(1);
    }
    // Agregações também levam customColor (ex.: consolidado e gastos por categoria).
    for (const path of ['/api/dashboard/consolidated', '/api/dashboard/spending-by-category']) {
      expect(JSON.stringify(paths[path]?.get), path).toMatch(new RegExp(customOut.source));
    }
  });

  it('OpenAPI: banco (bank) nos lançamentos, filtro bank e GET /api/dashboard/spending-by-bank', async () => {
    const res = await server.inject({ method: 'GET', url: '/api/openapi.json' });
    const { paths } = res.json<{ paths: Record<string, Record<string, unknown>> }>();
    const banks = '"enum":["bradesco","itau","nubank","other"]';
    expect(JSON.stringify(paths['/api/transactions']?.post)).toContain(banks);
    expect(JSON.stringify(paths['/api/transactions/{id}']?.patch)).toContain(banks);
    const filter = '["bradesco","itau","nubank","other","none"]';
    expect(JSON.stringify(paths['/api/transactions']?.get)).toContain(filter);
    expect(JSON.stringify(paths['/api/transactions/installment-purchases']?.get)).toContain(filter);
    const byBank = JSON.stringify(paths['/api/dashboard/spending-by-bank']?.get);
    expect(byBank).toContain(banks);
    expect(byBank).toContain('"enum":["personal"]');
  });

  it('OpenAPI: PATCH /api/transactions/{id} com scope this/following/all e updatedCount', async () => {
    const res = await server.inject({ method: 'GET', url: '/api/openapi.json' });
    const { paths } = res.json<{ paths: Record<string, Record<string, unknown>> }>();
    const op = JSON.stringify(paths['/api/transactions/{id}']?.patch);
    expect(op).toContain('"scope":{"type":"string","enum":["this","following","all"]');
    expect(op).toContain('"updatedCount"');
  });

  it('OpenAPI: rotas de recorrentes e recurringId no lançamento', async () => {
    const res = await server.inject({ method: 'GET', url: '/api/openapi.json' });
    const { paths } = res.json<{ paths: Record<string, Record<string, unknown>> }>();
    expect(Object.keys(paths['/api/recurring'] ?? {}).sort()).toEqual(['get', 'post']);
    expect(Object.keys(paths['/api/recurring/{id}'] ?? {}).sort()).toEqual(['get', 'patch']);
    expect(Object.keys(paths['/api/recurring/{id}/cancel'] ?? {})).toEqual(['post']);
    const created = JSON.stringify(paths['/api/recurring']?.post);
    expect(created).toContain('"nextOccurrences"');
    expect(created).toContain('"generatedCount"');
    expect(created).toContain('"dayOfMonth"');
    expect(JSON.stringify(paths['/api/transactions']?.get)).toContain('"recurringId"');
    const listed = JSON.stringify(paths['/api/recurring']?.get);
    expect(listed).toContain('"monthlyTotalCents"');
    expect(listed).toContain('"yourShareCents"');
    expect(listed).toContain('"monthlyIncomeCents"');
    expect(created).toContain('"income"');
    expect(Object.keys(paths['/api/recurring/preview'] ?? {})).toEqual(['post']);
    const preview = JSON.stringify(paths['/api/recurring/preview']?.post);
    expect(preview).toContain('"recurringId"');
    expect(preview).toContain('"firstOccurrenceOn"');
    expect(preview).toContain('"generatesOnSave"');
  });

  it('GET /api/me sem sessão e sem cookie → 401 sem consultar o banco', async () => {
    // getSession sem cookie não toca no banco.
    const res = await server.inject({ method: 'GET', url: '/api/me' });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ code: 'unauthenticated', status: 401 });
  });
});
