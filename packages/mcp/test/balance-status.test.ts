/**
 * Tool `get_balance_status` (ADR 0028): só leitura, funciona com conexão read, texto pt-BR com
 * hoje / fim do mês / ponto mais baixo / aviso sem receita / meses anteriores e estado vazio.
 * Os números vêm prontos do backend (a tool não recalcula nada).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { balanceStatusText } from '../src/index.js';
import { FakeBackend, sampleBalanceStatus } from './fake-backend.js';
import { connect, textOf, type Connected } from './helpers.js';

let conn: Connected | null = null;
afterEach(async () => {
  await conn?.close();
  conn = null;
});

describe('get_balance_status', () => {
  it('responde com o status pronto, mesmo em conexão só leitura', async () => {
    const backend = new FakeBackend();
    conn = await connect({ backend, canWrite: false, today: '2026-11-24' });
    const { tools } = await conn.client.listTools();
    const tool = tools.find((t) => t.name === 'get_balance_status');
    expect(tool?.annotations?.readOnlyHint).toBe(true);
    expect(tool?.description).toContain('Só PESSOAL');
    expect(tool?.description).toContain('Hoje é 2026-11-24');

    const r = await conn.client.callTool({ name: 'get_balance_status', arguments: {} });
    expect(r.isError).toBeFalsy();
    const text = textOf(r);
    expect(text).toContain('Status financeiro de novembro/2026 (só pessoal; não inclui o casal)');
    expect(text).toContain('Veio de outubro: R$ 1.850,00');
    expect(text).toContain('Hoje (24/11): R$ 1.997,00');
    expect(text).toContain('Previsto para o fim do mês: −R$ 412,30');
    expect(text).toContain(
      'Ponto mais baixo do mês: −R$ 412,30 em 28/11; não volta ao positivo neste mês',
    );
    expect(text).toContain('gastos R$ 11.853,00 (12, 1 recorrente)');
    expect(text).toContain('recorrentes ainda não lançados R$ 2.400,00 (1)');
    expect(text).toContain('Meses anteriores: outubro/2026 fechou em R$ 1.850,00');
    expect(text).not.toContain('nenhuma receita');
    expect(r.structuredContent).toMatchObject({ status: { month: '2026-11' } });
    expect(backend.calls.map((c) => c.method)).toEqual(['getBalanceStatus']);
  });

  it('sem receita no mês → aviso; volta ao positivo e ponto de partida no texto', () => {
    const s = sampleBalanceStatus();
    if (!s.current) throw new Error('fixture');
    const text = balanceStatusText({
      ...s,
      startingPoint: {
        date: '2026-10-31',
        amountCents: -50_000,
        updatedAt: '2026-11-01T12:00:00.000Z',
      },
      current: {
        ...s.current,
        carryInSource: 'starting_point',
        carryInCents: -50_000,
        hasIncome: false,
        recoversOn: '2026-11-29',
      },
      months: s.months.slice(1),
    });
    expect(text).toContain('Ponto de partida (fim de 31/10/2026): −R$ 500,00');
    expect(text).toContain('volta ao positivo em 29/11');
    expect(text).toContain('nenhuma receita lançada em novembro ainda');
    expect(text).not.toContain('Meses anteriores');
  });

  it('vazio → orienta a lançar ou definir o ponto de partida', () => {
    const text = balanceStatusText({
      ...sampleBalanceStatus(),
      empty: true,
      current: null,
      months: [],
      daily: [],
      countedFrom: null,
    });
    expect(text).toContain('ainda não há lançamentos pessoais nem ponto de partida');
  });
});

describe('ponto de partida pelo Claude', () => {
  it('ver → definir (tinha/devia) → substituir → remover', async () => {
    const backend = new FakeBackend();
    conn = await connect({ backend, canWrite: true, today: '2026-11-24' });
    const c = conn.client;
    const none = await c.callTool({ name: 'get_starting_balance', arguments: {} });
    expect(textOf(none)).toContain('não tem ponto de partida');

    const set = await c.callTool({
      name: 'set_starting_balance',
      arguments: { date: '2026-10-31', amount_cents: 50_000, situation: 'owed' },
    });
    expect(set.isError).toBeFalsy();
    expect(textOf(set)).toBe(
      'Ponto de partida definido (fim de 31/10/2026: estava devendo R$ 500,00). Só pessoal; lançamentos com data até esse dia deixam de contar no saldo acumulado.',
    );
    expect(backend.startingBalance).toMatchObject({ date: '2026-10-31', amountCents: -50_000 });

    const again = await c.callTool({
      name: 'set_starting_balance',
      arguments: { date: '2026-11-01', amount_cents: 200_000, situation: 'had_money' },
    });
    expect(textOf(again)).toContain('tinha R$ 2.000,00');
    expect(textOf(again)).toContain(
      'Substituiu o anterior (fim de 31/10/2026: estava devendo R$ 500,00)',
    );

    const seen = await c.callTool({ name: 'get_starting_balance', arguments: {} });
    expect(textOf(seen)).toContain('Ponto de partida (fim de 01/11/2026: tinha R$ 2.000,00)');

    const tools = (await c.listTools()).tools;
    const clear = tools.find((t) => t.name === 'clear_starting_balance');
    expect(clear?.annotations?.destructiveHint).toBe(true);
    expect(clear?.description).toContain('ANTES de chamar, confirme');

    const removed = await c.callTool({ name: 'clear_starting_balance', arguments: {} });
    expect(textOf(removed)).toContain(
      'Ponto de partida removido (era fim de 01/11/2026: tinha R$ 2.000,00)',
    );
    expect(backend.startingBalance).toBeNull();
    const twice = await c.callTool({ name: 'clear_starting_balance', arguments: {} });
    expect(textOf(twice)).toContain('nada mudou');
  });

  it('data futura → recusa em pt-BR sem chamar o backend', async () => {
    const backend = new FakeBackend();
    conn = await connect({ backend, canWrite: true, today: '2026-11-24' });
    const r = await conn.client.callTool({
      name: 'set_starting_balance',
      arguments: { date: '2026-11-25', amount_cents: 1_000, situation: 'had_money' },
    });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain('não pode ser uma data futura (hoje é 24/11/2026)');
    expect(backend.calls.filter((x) => x.method === 'setStartingBalance')).toHaveLength(0);
  });

  it('conexão só leitura: vê, mas não define nem remove', async () => {
    const backend = new FakeBackend();
    backend.startingBalance = {
      date: '2026-10-31',
      amountCents: 1_000,
      updatedAt: '2026-11-01T12:00:00.000Z',
    };
    conn = await connect({ backend, canWrite: false, today: '2026-11-24' });
    const c = conn.client;
    expect((await c.callTool({ name: 'get_starting_balance', arguments: {} })).isError).toBeFalsy();
    for (const [name, args] of [
      ['set_starting_balance', { date: '2026-11-01', amount_cents: 1, situation: 'had_money' }],
      ['clear_starting_balance', {}],
    ] as const) {
      const r = await c.callTool({ name, arguments: args });
      expect(r.isError).toBe(true);
      expect(textOf(r)).toContain('só permissão de leitura');
    }
    expect(backend.startingBalance).toMatchObject({ amountCents: 1_000 });
  });

  it('valor sem sinal no schema (o sinal vem de situation)', async () => {
    conn = await connect({ backend: new FakeBackend(), canWrite: true, today: '2026-11-24' });
    const r = await conn.client.callTool({
      name: 'set_starting_balance',
      arguments: { date: '2026-11-01', amount_cents: -100, situation: 'had_money' },
    });
    expect(r.isError).toBe(true);
  });
});
