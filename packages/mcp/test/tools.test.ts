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
  it('lista as 23 tools com descrições em pt-BR e "hoje" no texto', async () => {
    const { client } = await open();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'add_recurring',
      'add_transaction',
      'cancel_recurring',
      'clear_starting_balance',
      'create_category',
      'delete_category',
      'delete_transaction',
      'get_balance_status',
      'get_household_balance',
      'get_installment_purchase',
      'get_starting_balance',
      'get_summary',
      'list_categories',
      'list_households',
      'list_recurring',
      'list_transactions',
      'register_settlement',
      'rename_category',
      'search_transactions',
      'set_budget',
      'set_starting_balance',
      'update_recurring',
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
    const delCat = tools.find((t) => t.name === 'delete_category');
    expect(delCat?.annotations?.destructiveHint).toBe(true);
    expect(delCat?.description).toContain('ANTES de chamar, confirme');
    const create = tools.find((t) => t.name === 'create_category');
    expect(create?.inputSchema.required).toEqual(['name']);
    expect(Object.keys(create?.inputSchema.properties ?? {}).sort()).toEqual([
      'aliases',
      'kind',
      'name',
    ]);
  });

  it('também conecta pela era 2026-07-28 (negociação automática)', async () => {
    conn = await connect({ backend: new FakeBackend(), canWrite: true, today: TODAY }, 'auto');
    const { tools } = await conn.client.listTools();
    expect(tools).toHaveLength(23);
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
        bank: 'nubank',
        occurred_on: '2026-11-23',
      },
    });
    expect(textOf(r)).toBe(
      'Lançado: R$ 45,00 · Restaurantes e delivery · 23/11 · Pessoal · Nubank',
    );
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
      bank: 'nubank',
    });
  });

  it('pessoal sem banco → pede para perguntar; banco inválido → schema; casal com banco → recusa', async () => {
    const { client, backend } = await open();
    const r = await client.callTool({
      name: 'add_transaction',
      arguments: { type: 'expense', amount_cents: 4500, category: 'ifood', description: 'iFood' },
    });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain('Falta o banco');
    const invalid = await client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'expense',
        amount_cents: 4500,
        category: 'ifood',
        description: 'iFood',
        bank: 'santander',
      },
    });
    expect(invalid.isError).toBe(true);
    const couple = await client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'expense',
        amount_cents: 8000,
        category: 'Mercado',
        description: 'Mercado',
        context: 'household',
        bank: 'nubank',
      },
    });
    expect(couple.isError).toBe(true);
    expect(textOf(couple)).toContain('Lançamento do casal não tem banco');
    expect(backend.calls.some((c) => c.method === 'createTransaction')).toBe(false);
    // Casal sem banco: lança normalmente, sem banco no texto nem no corpo.
    const ok = await client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'expense',
        amount_cents: 8000,
        category: 'Mercado',
        description: 'Mercado',
        context: 'household',
      },
    });
    expect(textOf(ok)).toBe(
      'Lançado: R$ 80,00 · Mercado · 24/11 · Casal (Sandro & Laura) · pago por você',
    );
    expect(backend.calls.find((c) => c.method === 'createTransaction')?.args[0]).not.toHaveProperty(
      'bank',
    );
    expect(backend.transactions[0]?.bank).toBeNull();
    const coupleUpdate = await client.callTool({
      name: 'update_transaction',
      arguments: { id: backend.transactions[0]?.id, bank: 'itau' },
    });
    expect(textOf(coupleUpdate)).toContain('Lançamento do casal não tem banco');
  });

  it('update_transaction com scope: lote repassa o scope; não parcelado ignora', async () => {
    const { client, backend } = await open();
    await client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'expense',
        amount_cents: 90000,
        category: 'Compras',
        description: 'Celular',
        installments: 3,
        bank: 'itau',
      },
    });
    const id = backend.transactions[1]?.id as string;
    const batch = await client.callTool({
      name: 'update_transaction',
      arguments: { id, bank: 'nubank', scope: 'following' },
    });
    expect(textOf(batch)).toMatch(/^Alteradas 2 parcelas da compra: /);
    expect(batch.structuredContent).toMatchObject({ updated_count: 2 });
    expect(backend.transactions.map((t) => t.bank)).toEqual(['itau', 'nubank', 'nubank']);
    expect(backend.calls.find((c) => c.method === 'updateTransaction')?.args[1]).toEqual({
      bank: 'nubank',
      scope: 'following',
    });

    await client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'expense',
        amount_cents: 4500,
        category: 'ifood',
        description: 'iFood',
        bank: 'itau',
      },
    });
    const single = backend.transactions.at(-1)?.id as string;
    const one = await client.callTool({
      name: 'update_transaction',
      arguments: { id: single, amount_cents: 5000, scope: 'all' },
    });
    expect(textOf(one)).toMatch(/^Alterado: 24\/11 · −R\$ 50,00/);
    expect(backend.calls.filter((c) => c.method === 'updateTransaction').at(-1)?.args[1]).toEqual({
      amountCents: 5000,
    });
  });

  it('banco: parcelas com o mesmo banco, troca no update, filtro e "sem banco" na lista', async () => {
    const { client, backend } = await open();
    await client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'expense',
        amount_cents: 90000,
        category: 'Compras',
        description: 'Celular',
        installments: 3,
        bank: 'itau',
      },
    });
    expect(backend.transactions.map((t) => t.bank)).toEqual(['itau', 'itau', 'itau']);
    const id = backend.transactions[0]?.id as string;
    const upd = await client.callTool({
      name: 'update_transaction',
      arguments: { id, bank: 'bradesco' },
    });
    expect(textOf(upd)).toContain('· Bradesco ·');
    expect(backend.calls.find((c) => c.method === 'updateTransaction')?.args[1]).toEqual({
      bank: 'bradesco',
    });
    const nullBank = await client.callTool({
      name: 'update_transaction',
      arguments: { id, bank: null },
    });
    expect(nullBank.isError).toBe(true);

    const legacy = backend.transactions[1];
    if (legacy) legacy.bank = null;
    const all = await client.callTool({
      name: 'list_transactions',
      arguments: { month: '2026-12' },
    });
    expect(textOf(all)).toContain('sem banco');
    const filtered = await client.callTool({
      name: 'list_transactions',
      arguments: { bank: 'bradesco' },
    });
    expect(textOf(filtered)).toContain('1 lançamento(s)');
    // none: só pessoais sem banco; o casal (que nunca tem banco) não entra.
    await client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'expense',
        amount_cents: 8000,
        category: 'Mercado',
        description: 'Mercado do casal',
        context: 'household',
      },
    });
    const none = await client.callTool({ name: 'list_transactions', arguments: { bank: 'none' } });
    expect(textOf(none)).toContain('1 lançamento(s)');
    expect(textOf(none)).toContain('sem banco');
    expect(textOf(none)).not.toContain('Mercado do casal');
    expect(
      backend.calls.filter((c) => c.method === 'listTransactions').at(-2)?.args[0],
    ).toMatchObject({ bank: 'bradesco' });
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
        bank: 'nubank',
        installments: 3,
        payment_method: 'credit',
      },
    });
    expect(backend.transactions.map((t) => t.amountCents)).toEqual([33335, 33333, 33333]);
    expect(textOf(r)).toBe(
      'Lançado em 3x: 1ª de R$ 333,35 + 2 × R$ 333,33 (total R$ 1.000,01) · Compras · 1ª em 24/11, última em 24/01/2027 · Pessoal · Nubank',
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
        bank: 'nubank',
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
      arguments: {
        type: 'expense',
        amount_cents: 100,
        category: 'criptomoedas',
        description: 'x',
        bank: 'nubank',
      },
    });
    expect(unknown.isError).toBe(true);
    expect(textOf(unknown)).toContain('Categoria "criptomoedas" não encontrada');
    expect(textOf(unknown)).toContain('"Mercado"');
  });

  it('argumentos fora do schema são recusados antes do handler', async () => {
    const { client, backend } = await open();
    const r = await client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'expense',
        amount_cents: 45.5,
        category: 'Mercado',
        description: 'x',
        bank: 'nubank',
      },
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
        {
          type: 'expense',
          amount_cents: 100,
          category: 'Mercado',
          description: 'x',
          bank: 'nubank',
        },
      ],
      ['set_budget', { category: 'Mercado', amount_cents: 100 }],
      ['register_settlement', { from: 'eu', to: 'Laura', amount_cents: 100 }],
      ['delete_transaction', { id: '00000000-0000-7000-8000-000000000999' }],
      ['update_transaction', { id: '00000000-0000-7000-8000-000000000999', amount_cents: 1 }],
      ['create_category', { name: 'Card Games' }],
      ['rename_category', { category: 'Mercado', new_name: 'Feira' }],
      ['delete_category', { category: 'Mercado' }],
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
      arguments: {
        type: 'expense',
        amount_cents: 4500,
        category: 'ifood',
        description: 'iFood',
        bank: 'nubank',
      },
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
      arguments: {
        type: 'expense',
        amount_cents: 100,
        category: 'Mercado',
        description: 'x',
        bank: 'nubank',
      },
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

  it('mês corrente com gasto: estimativa do fim do mês rotulada; sem variação no 1º mês', async () => {
    const { client, backend } = await open();
    await backend.createTransaction({
      context: 'personal',
      type: 'expense',
      amountCents: 24_000,
      categoryId: backend.personalCategories[0]?.id ?? '',
      occurredOn: '2026-11-10',
      description: 'Mercado',
      bank: 'nubank',
    });
    const r = await client.callTool({ name: 'get_summary', arguments: {} });
    // 24.000 / 24 dias = R$ 10,00 por dia × 30 = R$ 300,00.
    expect(textOf(r)).toContain(
      'Estimativa (não é total): se seguir a média de R$ 10,00 por dia, o gasto chega a R$ 300,00 no fim do mês.',
    );
    expect(textOf(r)).not.toContain('Gastos vs.');
    expect(r.structuredContent).toMatchObject({
      estimate: { label: 'estimativa', expense_cents: 30_000, based_on_days: 24 },
    });
    expect(backend.calls.map((c) => c.method)).toContain('getDailyBreakdown');
  });

  it('com despesa no mês anterior: variação da média por dia vs. o mês anterior inteiro', async () => {
    const { client, backend } = await open();
    const categoryId = backend.personalCategories[0]?.id ?? '';
    // Uso antes de outubro: outubro não é o 1º mês, então compara.
    await backend.createTransaction({
      context: 'personal',
      type: 'expense',
      amountCents: 500,
      categoryId,
      occurredOn: '2026-09-20',
      description: 'Padaria',
      bank: 'nubank',
    });
    await backend.createTransaction({
      context: 'personal',
      type: 'expense',
      amountCents: 31_000,
      categoryId,
      occurredOn: '2026-10-15',
      description: 'Mercado',
      bank: 'nubank',
    });
    await backend.createTransaction({
      context: 'personal',
      type: 'expense',
      amountCents: 21_600,
      categoryId,
      occurredOn: '2026-11-10',
      description: 'Mercado',
      bank: 'nubank',
    });
    const r = await client.callTool({ name: 'get_summary', arguments: {} });
    // out: 31.000 / 31 = R$ 10,00 por dia; nov: 21.600 / 24 = R$ 9,00 → −10,0%.
    expect(textOf(r)).toContain(
      'Média por dia: R$ 9,00 · em outubro/2026 (mês inteiro) foi R$ 10,00: -10,0%.',
    );
    expect(r.structuredContent).toMatchObject({
      average_change: {
        month: '2026-10',
        previous_average_daily_expense_cents: 1_000,
        change_ratio: -0.1,
      },
    });
  });

  it('outubro como 1º mês de uso: get_summary não compara a média (mês possivelmente incompleto)', async () => {
    const { client, backend } = await open();
    const categoryId = backend.personalCategories[0]?.id ?? '';
    for (const [amountCents, occurredOn] of [
      [31_000, '2026-10-15'],
      [21_600, '2026-11-10'],
    ] as const) {
      await backend.createTransaction({
        context: 'personal',
        type: 'expense',
        amountCents,
        categoryId,
        occurredOn,
        description: 'Mercado',
        bank: 'nubank',
      });
    }
    const r = await client.callTool({ name: 'get_summary', arguments: {} });
    expect(textOf(r)).not.toContain('Média por dia');
    expect(r.structuredContent).not.toHaveProperty('average_change');
  });

  it('sem despesa no mês anterior: get_summary não mostra variação da média', async () => {
    const { client, backend } = await open();
    await backend.createTransaction({
      context: 'personal',
      type: 'expense',
      amountCents: 24_000,
      categoryId: backend.personalCategories[0]?.id ?? '',
      occurredOn: '2026-11-10',
      description: 'Mercado',
      bank: 'nubank',
    });
    const r = await client.callTool({ name: 'get_summary', arguments: {} });
    expect(textOf(r)).not.toContain('Média por dia');
    expect(r.structuredContent).not.toHaveProperty('average_change');
  });

  it('antes do dia 5 (projection null): get_summary não mostra estimativa', async () => {
    class EarlyBackend extends FakeBackend {
      override async getDailyBreakdown(input: Parameters<FakeBackend['getDailyBreakdown']>[0]) {
        return { ...(await super.getDailyBreakdown(input)), projection: null };
      }
    }
    const { client, backend } = await open({ backend: new EarlyBackend() });
    await backend.createTransaction({
      context: 'personal',
      type: 'expense',
      amountCents: 24_000,
      categoryId: backend.personalCategories[0]?.id ?? '',
      occurredOn: '2026-11-03',
      description: 'Mercado',
      bank: 'nubank',
    });
    const r = await client.callTool({ name: 'get_summary', arguments: {} });
    expect(textOf(r)).not.toContain('Estimativa');
    expect(r.structuredContent).not.toHaveProperty('estimate');
  });

  it('resumo de mês futuro: rotulado, sem poupança nem variação', async () => {
    const { client } = await open();
    const r = await client.callTool({ name: 'get_summary', arguments: { month: '2027-01' } });
    expect(textOf(r)).toContain(
      'Pessoal · janeiro/2027 (mês futuro: só o que já está lançado, como parcelas): previsto R$ 0,00.',
    );
    expect(textOf(r)).not.toContain('poupança');
    expect(textOf(r)).not.toContain('Gastos vs.');
  });
});

describe('parcelas (get_installment_purchase, list_transactions.installments_only)', () => {
  /** TV de R$ 3.000,00 em 10x a partir de 24/10 (24/10 passou, 24/11 = hoje). */
  async function tv(backend: FakeBackend, description = 'TV') {
    await backend.createTransaction({
      context: 'personal',
      type: 'expense',
      amountCents: 300_000,
      categoryId: backend.personalCategories[0]?.id ?? '',
      occurredOn: '2026-10-24',
      description,
      bank: 'nubank',
      paymentMethod: 'credit',
      installments: 10,
    });
    const first = backend.transactions.find((t) => t.description === description);
    if (!first?.installment) throw new Error('sem parcela');
    return first;
  }

  it('por id de parcela, group_id ou texto: total, já passou (hoje conta), falta e próxima', async () => {
    // Só leitura basta: é consulta.
    const backend = new FakeBackend();
    const { client } = await open({ backend, canWrite: false });
    const first = await tv(backend);
    const groupId = first.installment?.groupId ?? '';
    const third = backend.transactions.find((t) => t.installment?.number === 3);
    for (const args of [{ id: third?.id }, { group_id: groupId }, { search: 'tv' }]) {
      const r = await client.callTool({ name: 'get_installment_purchase', arguments: args });
      expect(r.isError, textOf(r)).toBeFalsy();
      expect(textOf(r)).toContain('TV · 10x');
      expect(textOf(r)).toContain(
        'Total R$ 3.000,00 · já passaram 2 de 10 (R$ 600,00) · falta R$ 2.400,00.',
      );
      expect(textOf(r)).toContain('Próxima: 24/12 · 3/10 · R$ 300,00 · termina em 24/07/2027.');
      expect(r.structuredContent).toMatchObject({ purchase: { groupId, remainingCents: 240_000 } });
    }
    expect(backend.calls.filter((c) => c.method === 'getInstallmentPurchase')).toHaveLength(3);
  });

  it('erros acionáveis: nenhum/dois identificadores, avulso, nada achado, texto ambíguo', async () => {
    const { client, backend } = await open();
    await tv(backend, 'TV da sala');
    await tv(backend, 'TV do quarto');
    await client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'expense',
        amount_cents: 4500,
        category: 'ifood',
        description: 'iFood',
        bank: 'nubank',
      },
    });
    const avulso = backend.transactions.find((t) => t.description === 'iFood');
    const cases: [Record<string, unknown>, string][] = [
      [{}, 'Informe só um'],
      [{ id: avulso?.id, search: 'tv' }, 'Informe só um'],
      [{ id: avulso?.id }, 'não é parcelado'],
      [{ search: 'geladeira' }, 'Nenhuma compra parcelada encontrada para "geladeira"'],
      [{ search: 'tv' }, 'Há 2 compras parceladas para "tv"'],
    ];
    for (const [args, message] of cases) {
      const r = await client.callTool({ name: 'get_installment_purchase', arguments: args });
      expect(r.isError).toBe(true);
      expect(textOf(r)).toContain(message);
    }
  });

  it('list_transactions com installments_only repassa installments=only', async () => {
    const { client, backend } = await open();
    await tv(backend);
    await client.callTool({
      name: 'add_transaction',
      arguments: {
        type: 'expense',
        amount_cents: 4500,
        category: 'ifood',
        description: 'iFood',
        bank: 'nubank',
      },
    });
    const r = await client.callTool({
      name: 'list_transactions',
      arguments: { month: '2026-12', installments_only: true },
    });
    expect(textOf(r)).toContain('parcela 3/10');
    expect(textOf(r)).not.toContain('iFood');
    expect(backend.calls.find((c) => c.method === 'listTransactions')?.args[0]).toMatchObject({
      installments: 'only',
      from: '2026-12-01',
      to: '2026-12-31',
    });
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

describe('categorias pessoais (create/rename/delete_category)', () => {
  it('cria pessoal (despesa por padrão), com apelidos; nome repetido → "já existe" sem criar', async () => {
    const { client, backend } = await open();
    const r = await client.callTool({ name: 'create_category', arguments: { name: 'Card Games' } });
    expect(r.isError, textOf(r)).toBeFalsy();
    expect(textOf(r)).toBe(
      'Categoria criada: Card Games · despesa · Pessoal · sem apelidos. Ela está sem cor; dá para escolher uma cor pela tela Categorias do app.',
    );
    expect(r.structuredContent).toMatchObject({
      created: true,
      category: {
        name: 'Card Games',
        kind: 'expense',
        context: 'personal',
        colorIndex: null,
        customColor: null,
      },
    });
    const income = await client.callTool({
      name: 'create_category',
      arguments: { name: 'Freelas', kind: 'income', aliases: ['bico'], context: 'household' },
    });
    expect(textOf(income)).toBe(
      'Categoria criada: Freelas · receita · Pessoal · apelidos: bico. Ela está sem cor; dá para escolher uma cor pela tela Categorias do app.',
    );
    // Sempre pessoal: um "context" mandado pelo modelo é descartado pelo schema.
    expect(
      backend.calls.filter((c) => c.method === 'createCategory').map((c) => c.args[0]),
    ).toEqual([
      { kind: 'expense', name: 'Card Games' },
      { kind: 'income', name: 'Freelas', aliases: ['bico'] },
    ]);
    const before = backend.personalCategories.length;
    const dup = await client.callTool({
      name: 'create_category',
      arguments: { name: 'card games', aliases: ['cartas'] },
    });
    expect(dup.isError).toBeFalsy();
    expect(textOf(dup)).toContain('Já existe a categoria pessoal de despesa "Card Games"');
    expect(textOf(dup)).toContain('nada foi criado');
    expect(textOf(dup)).toContain('rename_category');
    expect(dup.structuredContent).toMatchObject({ created: false });
    expect(backend.personalCategories).toHaveLength(before);
  });

  it('renomeia por nome exato ou apelido; troca apelidos; exige algo para mudar', async () => {
    const backend = new FakeBackend({ extraCategories: [{ name: 'Card Games' }] });
    const { client } = await open({ backend });
    const r = await client.callTool({
      name: 'rename_category',
      arguments: { category: 'card games', new_name: 'Jogos de cartas', aliases: ['magic'] },
    });
    expect(r.isError, textOf(r)).toBeFalsy();
    expect(textOf(r)).toContain(
      'Categoria renomeada: "Card Games" → Jogos de cartas · despesa · Pessoal · apelidos: magic',
    );
    const byAlias = await client.callTool({
      name: 'rename_category',
      arguments: { category: 'magic', aliases: [] },
    });
    expect(textOf(byAlias)).toBe(
      'Apelidos atualizados: Jogos de cartas · despesa · Pessoal · sem apelidos',
    );
    const nothing = await client.callTool({
      name: 'rename_category',
      arguments: { category: 'Jogos de cartas' },
    });
    expect(nothing.isError).toBe(true);
    expect(textOf(nothing)).toContain('new_name');
  });

  it('só pessoais: nome do casal → explica que é pela tela; parcial não basta (sugere)', async () => {
    const backend = new FakeBackend({ extraCategories: [{ name: 'Jogos de cartas' }] });
    const base = backend.householdCategories[0];
    if (!base) throw new Error('sem categorias do casal');
    // Categoria só do casal (não existe entre as pessoais).
    backend.householdCategories.push({
      ...base,
      id: '20000000-0000-7000-8000-0000000000ff',
      name: 'Casamento',
      systemKey: null,
      aliases: [],
    });
    const { client } = await open({ backend });
    for (const [name, args] of [
      ['rename_category', { category: 'Casamento', new_name: 'Festa' }],
      ['delete_category', { category: 'casamento' }],
    ] as const) {
      const r = await client.callTool({ name, arguments: args });
      expect(r.isError, name).toBe(true);
      expect(textOf(r)).toContain('é uma categoria do casal (Sandro & Laura)');
      expect(textOf(r)).toContain('tela Categorias');
    }
    const partial = await client.callTool({
      name: 'delete_category',
      arguments: { category: 'Jogos' },
    });
    expect(partial.isError).toBe(true);
    expect(textOf(partial)).toContain('Você quis dizer "Jogos de cartas"?');
    expect(backend.calls.some((c) => c.method === 'deleteCategory')).toBe(false);
    expect(backend.calls.some((c) => c.method === 'updateCategory')).toBe(false);
  });

  it('id que não é pessoal segue para a API decidir (casal/outra pessoa → erro dela)', async () => {
    const { client, backend } = await open();
    const householdId = backend.householdCategories[0]?.id ?? '';
    const r = await client.callTool({
      name: 'rename_category',
      arguments: { category: householdId, new_name: 'X' },
    });
    expect(r.isError).toBe(true);
    expect(backend.calls.find((c) => c.method === 'updateCategory')?.args[0]).toBe(householdId);
    expect(backend.householdCategories[0]?.name).toBe('Moradia');
  });

  it('exclui pessoal criada e sem lançamentos, descrevendo a regra; padrão → erro', async () => {
    const backend = new FakeBackend({ extraCategories: [{ name: 'Jogos de cartas' }] });
    const { client } = await open({ backend });
    const r = await client.callTool({
      name: 'delete_category',
      arguments: { category: 'Jogos de cartas' },
    });
    expect(r.isError, textOf(r)).toBeFalsy();
    expect(textOf(r)).toBe(
      'Categoria excluída: "Jogos de cartas" (despesa, Pessoal). Ela não tinha lançamentos; orçamentos dela, se havia, foram apagados junto.',
    );
    expect(backend.personalCategories.some((c) => c.name === 'Jogos de cartas')).toBe(false);
    const sys = await client.callTool({ name: 'delete_category', arguments: { category: 'Pets' } });
    expect(sys.isError).toBe(true);
    expect(backend.personalCategories.some((c) => c.name === 'Pets')).toBe(true);
  });
});
