/**
 * Tools de gastos recorrentes (add/list/update/cancel_recurring) contra o backend falso: texto
 * curto + structuredContent, banco só no pessoal, escopo read, "recorrente" na listagem de
 * lançamentos. As regras de geração/isolamento são testadas na API (unit + integração).
 */
import type { RecurringDto } from '@repo/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { READ_ONLY_MESSAGE, type McpContext } from '../src/index.js';
import { FakeBackend, SANDRO } from './fake-backend.js';
import { connect, textOf, type Connected } from './helpers.js';

const TODAY = '2026-11-24';
let conn: Connected | null = null;

afterEach(async () => {
  await conn?.close();
  conn = null;
});

async function open(ctx: Partial<McpContext> & { backend?: FakeBackend } = {}) {
  const backend = ctx.backend ?? new FakeBackend();
  conn = await connect({ backend, canWrite: true, today: TODAY, ...ctx });
  return { backend, client: conn.client };
}

const netflix = {
  description: 'Netflix',
  amount_cents: 5590,
  category: 'netflix',
  day_of_month: 15,
  bank: 'nubank',
};

describe('tools de recorrentes', () => {
  it('descrições proíbem receita e valor variável e pedem confirmação no cancelamento', async () => {
    const { client } = await open();
    const { tools } = await client.listTools();
    const add = tools.find((t) => t.name === 'add_recurring');
    expect(add?.description).toContain('SÓ DESPESA DE VALOR FIXO');
    expect(add?.description).toContain('PROIBIDO para receitas');
    expect(add?.description).toContain('luz/energia');
    expect(add?.description).toContain('Hoje é 2026-11-24');
    expect(add?.inputSchema.required).toEqual(
      expect.arrayContaining(['description', 'amount_cents', 'category', 'day_of_month']),
    );
    expect(Object.keys(add?.inputSchema.properties ?? {})).not.toContain('type');
    const cancel = tools.find((t) => t.name === 'cancel_recurring');
    expect(cancel?.annotations?.destructiveHint).toBe(true);
    expect(cancel?.description).toContain('ANTES de chamar, confirme');
    expect(tools.find((t) => t.name === 'list_recurring')?.annotations?.readOnlyHint).toBe(true);
  });

  it('add_recurring pessoal: texto curto com próximas datas + structuredContent', async () => {
    const { client, backend } = await open();
    const r = await client.callTool({ name: 'add_recurring', arguments: netflix });
    expect(r.isError, textOf(r)).toBeFalsy();
    expect(textOf(r)).toBe(
      'Recorrente criado: R$ 55,90 · Netflix · Assinaturas · todo dia 15 · Pessoal · Nubank. Próximos lançamentos: 15/12, 15/01/2027, 15/02/2027.',
    );
    const sc = r.structuredContent as { recurring: RecurringDto; generated: unknown[] };
    expect(sc.recurring.dayOfMonth).toBe(15);
    expect(sc.generated).toEqual([]);
    expect(backend.calls.find((c) => c.method === 'createRecurring')?.args[0]).toMatchObject({
      context: 'personal',
      type: 'expense',
      amountCents: 5590,
      dayOfMonth: 15,
      bank: 'nubank',
    });
  });

  it('cobrança hoje sai na hora e aparece como "recorrente" em list_transactions', async () => {
    const { client } = await open();
    const r = await client.callTool({
      name: 'add_recurring',
      arguments: { ...netflix, day_of_month: 24 },
    });
    expect(textOf(r)).toContain('Já lancei o de 24/11.');
    const list = await client.callTool({ name: 'list_transactions', arguments: {} });
    expect(textOf(list)).toContain('· recorrente ·');
  });

  it('pessoal sem banco → pede para perguntar; casal com banco → recusa; nada criado', async () => {
    const { client, backend } = await open();
    const noBank: Record<string, unknown> = { ...netflix, bank: undefined };
    const a = await client.callTool({ name: 'add_recurring', arguments: noBank });
    expect(a.isError).toBe(true);
    expect(textOf(a)).toContain('Falta o banco');
    const b = await client.callTool({
      name: 'add_recurring',
      arguments: { ...netflix, description: 'Aluguel', category: 'aluguel', context: 'household' },
    });
    expect(b.isError).toBe(true);
    expect(textOf(b)).toContain('não tem banco');
    expect(backend.recurring).toHaveLength(0);
  });

  it('casal sem banco: pago por quem fala', async () => {
    const { client, backend } = await open();
    const r = await client.callTool({
      name: 'add_recurring',
      arguments: {
        description: 'Aluguel',
        amount_cents: 250_001,
        category: 'aluguel',
        day_of_month: 5,
        context: 'household',
      },
    });
    expect(r.isError, textOf(r)).toBeFalsy();
    expect(textOf(r)).toContain('Casal (Sandro & Laura) · pago por você');
    expect(backend.recurring[0]?.paidByUserId).toBe(SANDRO);
    // "Sua metade" vem pronta do servidor (quem criou arca com o centavo ímpar).
    const list = await client.callTool({
      name: 'list_recurring',
      arguments: { context: 'household' },
    });
    expect(textOf(list)).toContain('Total por mês: R$ 2.500,01 · sua metade: R$ 1.250,01.');
  });

  it('list → update → cancel; cancelado não se altera', async () => {
    const { client } = await open();
    await client.callTool({ name: 'add_recurring', arguments: netflix });
    const list = await client.callTool({ name: 'list_recurring', arguments: {} });
    const [item] = (list.structuredContent as { items: RecurringDto[] }).items;
    expect(textOf(list)).toContain('1 gasto(s) recorrente(s) ativo(s):');
    expect(textOf(list)).toContain(`próximo 15/12 · 0 lançado(s) · id: ${item?.id ?? ''}`);
    expect(textOf(list)).toContain('Total por mês: R$ 55,90 (os do casal pelo valor cheio).');
    expect(list.structuredContent).toMatchObject({
      summary: { monthlyTotalCents: 5590, yourShareCents: null },
    });

    const up = await client.callTool({
      name: 'update_recurring',
      arguments: { id: item?.id, amount_cents: 5990 },
    });
    expect(textOf(up)).toBe(
      'Recorrente alterado: R$ 59,90 · Netflix · Assinaturas · todo dia 15 · Pessoal · Nubank. Vale a partir de 15/12; os já lançados não mudam.',
    );

    const cancel = await client.callTool({ name: 'cancel_recurring', arguments: { id: item?.id } });
    expect(textOf(cancel)).toContain('Recorrente cancelado: R$ 59,90 · Netflix');
    expect(textOf(cancel)).toContain('os 0 já lançado(s) continuam');

    const again = await client.callTool({
      name: 'update_recurring',
      arguments: { id: item?.id, amount_cents: 100 },
    });
    expect(again.isError).toBe(true);
    expect(textOf(again)).toContain('cancelado');
    const empty = await client.callTool({ name: 'list_recurring', arguments: {} });
    expect(textOf(empty)).toBe('Nenhum gasto recorrente ativo.');
  });

  it('escopo read: escrita recusada, listagem permitida', async () => {
    const { client, backend } = await open({ canWrite: false });
    for (const name of ['add_recurring', 'update_recurring', 'cancel_recurring']) {
      const r = await client.callTool({
        name,
        arguments:
          name === 'add_recurring' ? netflix : { id: '00000000-0000-7000-8000-000000000001' },
      });
      expect(textOf(r)).toBe(READ_ONLY_MESSAGE);
    }
    expect(backend.calls.some((c) => c.method.endsWith('Recurring'))).toBe(false);
    const list = await client.callTool({ name: 'list_recurring', arguments: {} });
    expect(list.isError).toBeFalsy();
  });
});
