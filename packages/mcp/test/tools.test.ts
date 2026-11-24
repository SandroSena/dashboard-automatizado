import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  balanceSentence,
  formatCents,
  McpUserError,
  READ_ONLY_MESSAGE,
  type McpContext,
} from '../src/index.js';
import { FakeBackend, HOUSEHOLD, LAURA, SANDRO } from './fake-backend.js';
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

describe('formatação', () => {
  it('centavos em pt-BR', () => {
    expect(formatCents(4500)).toBe('R$ 45,00');
    expect(formatCents(120050)).toBe('R$ 1.200,50');
    expect(formatCents(100000000)).toBe('R$ 1.000.000,00');
    expect(formatCents(5)).toBe('R$ 0,05');
    expect(formatCents(-4550)).toBe('−R$ 45,50');
  });
});

describe('servidor MCP (cliente real do SDK, in-process)', () => {
  it('lista as 11 tools com descrições em pt-BR e "hoje" no texto', async () => {
    const { client } = await open();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'add_transaction',
      'delete_transaction',
      'get_household_balance',
      'get_summary',
      'list_categories',
      'list_households',
      'list_transactions',
      'register_settlement',
      'search_transactions',
      'set_budget',
      'update_transaction',
    ]);
    const add = tools.find((t) => t.name === 'add_transaction');
    expect(add?.description).toContain('CENTAVOS');
    expect(add?.description).toContain('Hoje é 2026-11-24 (terça-feira)');
    expect(add?.description).toContain('PERGUNTE');
    expect(add?.inputSchema.required).toEqual(
      expect.arrayContaining(['type', 'amount_cents', 'category', 'description']),
    );
    const del = tools.find((t) => t.name === 'delete_transaction');
    expect(del?.annotations?.destructiveHint).toBe(true);
  });

  it('também conecta pela era 2026-07-28 (negociação automática)', async () => {
    conn = await connect({ backend: new FakeBackend(), canWrite: true, today: TODAY }, 'auto');
    const { tools } = await conn.client.listTools();
    expect(tools).toHaveLength(11);
  });

  it('add_transaction devolve confirmação curta + structuredContent', async () => {
    const { client, backend } = await open();
    const r = await client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'expense',
        amount_cents: 4500,
        category: 'ifood',
        description: 'iFood',
        occurred_on: '2026-11-23',
      },
    });
    expect(textOf(r)).toBe('Lançado: R$ 45,00 · Restaurantes e delivery · 23/11 · Pessoal');
    const data = r.structuredContent as { transaction_ids: string[] };
    expect(data.transaction_ids).toEqual([backend.transactions[0]?.id]);
    const body = backend.calls.find((c) => c.method === 'createTransaction')?.args[0];
    expect(body).toEqual({
      context: 'personal',
      type: 'expense',
      amountCents: 4500,
      categoryId: backend.transactions[0]?.category.id,
      occurredOn: '2026-11-23',
      description: 'iFood',
    });
  });

  it('parcelado: resto dos centavos na 1ª parcela, texto com total', async () => {
    const { client, backend } = await open();
    const r = await client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'expense',
        amount_cents: 100001,
        category: 'Compras',
        description: 'Sofá',
        installments: 3,
        payment_method: 'credit',
      },
    });
    expect(backend.transactions.map((t) => t.amountCents)).toEqual([33335, 33333, 33333]);
    expect(textOf(r)).toBe(
      'Lançado em 3x: 1ª de R$ 333,35 + 2 × R$ 333,33 (total R$ 1.000,01) · Compras · 1ª em 24/11, última em 24/01/2027 · Pessoal',
    );
  });

  it('casal: paid_by padrão = quem fala; por nome = membro ativo', async () => {
    const { client, backend } = await open();
    await client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'expense',
        amount_cents: 20000,
        category: 'Mercado',
        description: 'Mercado',
        context: 'household',
      },
    });
    await client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'expense',
        amount_cents: 12000,
        category: 'luz',
        description: 'Luz',
        context: 'household',
        paid_by: 'laura',
      },
    });
    expect(backend.transactions.map((t) => [t.householdId, t.paidByUserId])).toEqual([
      [HOUSEHOLD, SANDRO],
      [HOUSEHOLD, LAURA],
    ]);
  });

  it('erros acionáveis: ex-membro, receita no casal, paid_by no pessoal, sem casal', async () => {
    const { client, backend } = await open();
    const former = await client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'expense',
        amount_cents: 100,
        category: 'Mercado',
        description: 'x',
        context: 'household',
        paid_by: 'Ana',
      },
    });
    expect(former.isError).toBe(true);
    expect(textOf(former)).toContain('ex-membro');
    expect(textOf(former)).toContain('"Laura Sena"');

    const income = await client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'income',
        amount_cents: 100,
        category: 'Salário',
        description: 'x',
        context: 'household',
      },
    });
    expect(textOf(income)).toContain('O casal só registra despesas');

    const personalPaidBy = await client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'expense',
        amount_cents: 100,
        category: 'Mercado',
        description: 'x',
        paid_by: 'Laura',
      },
    });
    expect(textOf(personalPaidBy)).toContain('não tem "quem pagou"');
    expect(backend.transactions).toHaveLength(0);

    await conn?.close();
    const alone = await open({ backend: new FakeBackend({ withHousehold: false }) });
    const noHousehold = await alone.client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'expense',
        amount_cents: 100,
        category: 'Mercado',
        description: 'x',
        context: 'household',
      },
    });
    expect(textOf(noHousehold)).toContain('não participa de um casal');
  });

  it('categoria desconhecida ou ambígua → lista opções para perguntar', async () => {
    const { client } = await open();
    const unknown = await client.callTool({
      name: 'add_transaction',
      arguments: { type: 'expense', amount_cents: 100, category: 'criptomoedas', description: 'x' },
    });
    expect(unknown.isError).toBe(true);
    expect(textOf(unknown)).toContain('Categoria "criptomoedas" não encontrada');
    expect(textOf(unknown)).toContain('"Mercado"');
  });

  it('argumentos fora do schema são recusados antes do handler', async () => {
    const { client, backend } = await open();
    const r = await client.callTool({
      name: 'add_transaction',
      arguments: { type: 'expense', amount_cents: 45.5, category: 'Mercado', description: 'x' },
    });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toMatch(/amount_cents/);
    expect(backend.calls.some((c) => c.method === 'createTransaction')).toBe(false);
  });

  it('conexão só de leitura: escrita recusada com instrução; leitura funciona', async () => {
    const { client, backend } = await open({ canWrite: false });
    for (const [name, args] of [
      [
        'add_transaction',
        { type: 'expense', amount_cents: 100, category: 'Mercado', description: 'x' },
      ],
      ['set_budget', { category: 'Mercado', amount_cents: 100 }],
      ['register_settlement', { from: 'eu', to: 'Laura', amount_cents: 100 }],
      ['delete_transaction', { id: '00000000-0000-7000-8000-000000000999' }],
      ['update_transaction', { id: '00000000-0000-7000-8000-000000000999', amount_cents: 1 }],
    ] as const) {
      const r = await client.callTool({ name, arguments: args });
      expect(r.isError, name).toBe(true);
      expect(textOf(r)).toBe(READ_ONLY_MESSAGE);
    }
    expect(backend.calls.filter((c) => c.method !== 'me')).toHaveLength(0);
    const read = await client.callTool({ name: 'list_households', arguments: {} });
    expect(read.isError).toBeFalsy();
    expect(textOf(read)).toContain('Sandro (você), Laura Sena · ex-membros: Ana');
  });

  it('saldo e acerto do ponto de vista de quem fala', async () => {
    const { client } = await open();
    const balance = await client.callTool({ name: 'get_household_balance', arguments: {} });
    expect(textOf(balance)).toBe('Casal (Sandro & Laura): Laura Sena deve R$ 45,50 para você.');
    const s = await client.callTool({
      name: 'register_settlement',
      arguments: { from: 'Laura', to: 'eu', amount_cents: 4550 },
    });
    expect(textOf(s)).toContain('Acerto registrado: Laura Sena pagou R$ 45,50 para você · 24/11');
    expect(textOf(s)).toContain('não conta como gasto');

    await conn?.close();
    const laura = await open({ backend: new FakeBackend({ userId: LAURA }) });
    const asLaura = await laura.client.callTool({ name: 'get_household_balance', arguments: {} });
    expect(textOf(asLaura)).toBe('Casal (Sandro & Laura): Você deve R$ 45,50 para Sandro.');
  });

  it('update/delete por id; listar mostra ids', async () => {
    const { client, backend } = await open();
    await client.callTool({
      name: 'add_transaction',
      arguments: { type: 'expense', amount_cents: 4500, category: 'ifood', description: 'iFood' },
    });
    const id = backend.transactions[0]?.id as string;
    const list = await client.callTool({
      name: 'list_transactions',
      arguments: { month: '2026-11' },
    });
    expect(textOf(list)).toContain(`id: ${id}`);
    const upd = await client.callTool({
      name: 'update_transaction',
      arguments: { id, amount_cents: 5000, category: 'Mercado' },
    });
    expect(textOf(upd)).toContain('Alterado: 24/11 · −R$ 50,00 · iFood · Mercado · Pessoal');
    const empty = await client.callTool({ name: 'update_transaction', arguments: { id } });
    expect(textOf(empty)).toContain('Informe ao menos um campo');
    const del = await client.callTool({ name: 'delete_transaction', arguments: { id } });
    expect(textOf(del)).toContain('Excluído: 24/11 · −R$ 50,00 · iFood');
    expect(backend.transactions).toHaveLength(0);
  });

  it('erro inesperado do backend → mensagem genérica e onError (sem argumentos)', async () => {
    const backend = new FakeBackend();
    backend.listCategories = () => Promise.reject(new Error('conexão perdida com 10.0.0.1'));
    const onError = vi.fn();
    const { client } = await open({ backend, onError });
    const r = await client.callTool({
      name: 'list_categories',
      arguments: {},
    });
    expect(r.isError).toBe(true);
    expect(textOf(r)).not.toContain('10.0.0.1');
    expect(onError).toHaveBeenCalledWith('list_categories', expect.any(Error));
  });

  it('McpUserError com issues vira lista legível', async () => {
    const backend = new FakeBackend();
    backend.createTransaction = () =>
      Promise.reject(
        new McpUserError('Alguns campos estão inválidos.', [
          { field: 'occurredOn', message: 'Data fora do intervalo permitido' },
        ]),
      );
    const { client } = await open({ backend });
    const r = await client.callTool({
      name: 'add_transaction',
      arguments: { type: 'expense', amount_cents: 100, category: 'Mercado', description: 'x' },
    });
    expect(textOf(r)).toBe(
      'Alguns campos estão inválidos.\n- occurredOn: Data fora do intervalo permitido',
    );
  });

  it('resumo do mês com poupança "—" sem receita', async () => {
    const { client } = await open();
    const r = await client.callTool({ name: 'get_summary', arguments: {} });
    expect(textOf(r)).toContain('Pessoal · novembro/2026 (até 24/11): recebido R$ 0,00');
    expect(textOf(r)).toContain('poupança —');
  });
});

describe('balanceSentence', () => {
  it('quites', () => {
    expect(
      balanceSentence({
        householdId: HOUSEHOLD,
        status: 'settled',
        debtorUserId: null,
        creditorUserId: null,
        amountCents: 0,
        viewerRole: 'none',
        since: null,
        members: [],
      }),
    ).toBe('Vocês estão quites.');
  });
});

describe('resolução de casal', () => {
  it('nome que não confere não cai no único casal (pergunta)', async () => {
    const { client, backend } = await open();
    const r = await client.callTool({
      name: 'get_household_balance',
      arguments: { household: 'Outro' },
    });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain('Casal "Outro" não encontrado');
    expect(backend.calls.some((c) => c.method === 'getHouseholdBalance')).toBe(false);
  });
});
