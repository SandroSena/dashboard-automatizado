import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { problem, server } from '@/test/api-mocks';
import {
  apiRequest,
  ApiError,
  errorMessage,
  fieldErrorsFromProblem,
  formatRetryAfter,
  parseRetryAfter,
} from './api-client';
import { safeRedirect } from './session';

describe('apiRequest', () => {
  it('envia JSON same-origin e valida a resposta com o schema do contrato', async () => {
    let seen: Request | undefined;
    server.use(
      http.post('*/api/eco', ({ request }) => {
        seen = request;
        return HttpResponse.json({ ok: true });
      }),
    );
    const data = await apiRequest('/api/eco', {
      method: 'POST',
      body: { a: 1 },
      schema: z.object({ ok: z.boolean() }),
    });
    expect(data).toEqual({ ok: true });
    expect(seen?.headers.get('content-type')).toBe('application/json');
    expect(seen?.credentials).toBe('same-origin');
    expect(await seen?.json()).toEqual({ a: 1 });
  });

  it('problem+json vira ApiError tipado com Retry-After', async () => {
    server.use(
      http.get('*/api/x', () =>
        problem(429, 'too_many_requests', 'Calma.', { headers: { 'retry-after': '120' } }),
      ),
    );
    const error = await apiRequest('/api/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 429, code: 'too_many_requests', retryAfterSeconds: 120 });
    expect(errorMessage(error)).toBe('Muitas tentativas. Tente de novo em 2 minutos.');
  });

  it('erro sem problem+json ganha código sintético http_<status>', async () => {
    server.use(http.get('*/api/x', () => new HttpResponse('<html>', { status: 502 })));
    const error = await apiRequest('/api/x').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 502, code: 'http_502' });
    expect(errorMessage(error)).toMatch(/Algo deu errado/);
  });

  it('falha de rede vira ApiError status 0', async () => {
    server.use(http.get('*/api/x', () => HttpResponse.error()));
    const error = await apiRequest('/api/x').catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 0, code: 'network_error' });
    expect(errorMessage(error)).toMatch(/Verifique sua conexão/);
  });

  it('resposta fora do contrato vira invalid_response', async () => {
    server.use(http.get('*/api/x', () => HttpResponse.json({ ok: 'sim' })));
    const error = await apiRequest('/api/x', { schema: z.object({ ok: z.boolean() }) }).catch(
      (e: unknown) => e,
    );
    expect(error).toMatchObject({ code: 'invalid_response' });
  });
});

describe('fieldErrorsFromProblem', () => {
  const err = (code: string, errors?: { path: string; message: string }[]) =>
    new ApiError({
      type: 't',
      title: 'Erro',
      status: 422,
      code,
      detail: 'Detalhe do servidor.',
      ...(errors ? { errors } : {}),
    });

  it('mapeia errors[].path "body.campo" para o campo conhecido (um erro por campo)', () => {
    const e = err('validation_error', [
      { path: 'body.email', message: 'E-mail inválido.' },
      { path: 'body.email', message: 'Outro.' },
      { path: 'body.desconhecido', message: 'Ignorado.' },
      { path: 'body.password', message: 'Curta.' },
    ]);
    expect(fieldErrorsFromProblem(e, ['email', 'password'])).toEqual([
      { field: 'email', message: 'E-mail inválido.' },
      { field: 'password', message: 'Curta.' },
    ]);
  });

  it('sem errors[], usa o mapa de código → campo com o detail', () => {
    expect(
      fieldErrorsFromProblem(err('password_too_common'), ['password'], {
        password_too_common: 'password',
      }),
    ).toEqual([{ field: 'password', message: 'Detalhe do servidor.' }]);
    expect(fieldErrorsFromProblem(err('outro'), ['password'])).toEqual([]);
    expect(fieldErrorsFromProblem(new Error('x'), ['password'])).toEqual([]);
  });
});

describe('Retry-After', () => {
  it('aceita segundos ou data HTTP', () => {
    expect(parseRetryAfter('90')).toBe(90);
    expect(parseRetryAfter(null)).toBeUndefined();
    const now = new Date('2026-11-24T12:00:00Z');
    expect(parseRetryAfter('Tue, 24 Nov 2026 12:05:00 GMT', now)).toBe(300);
    expect(parseRetryAfter('lixo')).toBeUndefined();
  });

  it('formata em segundos/minutos pt-BR', () => {
    expect(formatRetryAfter(1)).toBe('Tente de novo em 1 segundo.');
    expect(formatRetryAfter(45)).toBe('Tente de novo em 45 segundos.');
    expect(formatRetryAfter(60)).toBe('Tente de novo em 1 minuto.');
    expect(formatRetryAfter(900)).toBe('Tente de novo em 15 minutos.');
    expect(formatRetryAfter(undefined)).toBe('Tente de novo em alguns minutos.');
  });
});

describe('safeRedirect', () => {
  it('aceita só caminhos internos', () => {
    expect(safeRedirect('/preferencias?escopo=casal')).toBe('/preferencias?escopo=casal');
    expect(safeRedirect('//evil.example')).toBeUndefined();
    expect(safeRedirect('/\\evil.example')).toBeUndefined();
    expect(safeRedirect('https://evil.example')).toBeUndefined();
    expect(safeRedirect('/entrar')).toBeUndefined();
    expect(safeRedirect(undefined)).toBeUndefined();
  });
});
