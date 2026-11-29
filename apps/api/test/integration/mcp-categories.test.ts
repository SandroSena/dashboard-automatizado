/**
 * Categorias pelo MCP (create/rename/delete_category): cada pessoa mexe só nas suas categorias
 * pessoais. O que a Laura cria/renomeia/exclui não afeta o Sandro; ninguém altera categoria de
 * outra pessoa nem do casal pelo Claude (nem por id); token `read` não escreve. Cliente MCP real
 * do SDK, Postgres real (RLS ligado), mesmos casos de uso das rotas HTTP.
 */
import type { Client } from '@modelcontextprotocol/client';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  NOV_24_CLOCK,
  call,
  createHarness,
  createToken,
  createWorld,
  type World,
} from '../support/harness.js';
import { callTool, mcpClient } from '../support/mcp.js';

const h = createHarness({}, { clock: NOV_24_CLOCK });
let w: World;
const open: Client[] = [];

beforeEach(async () => {
  await h.reset();
  w = await createWorld(h);
});
afterEach(async () => {
  for (const c of open.splice(0)) await c.close();
});
afterAll(() => h.close());

async function asUser(person: World['sandro'], scopes: ('read' | 'write')[] = ['read', 'write']) {
  const { token } = await createToken(h, person, scopes);
  const client = await mcpClient(h.server, token);
  open.push(client);
  return client;
}

interface Row {
  id: string;
  owner_id: string | null;
  household_id: string | null;
  name: string;
  kind: string;
  color_index: number | null;
  custom_color: string | null;
  aliases: string[];
}

/** Categorias criadas pelo usuário (sem system_key), lidas como dono do schema (sem RLS). */
async function customCategories(): Promise<Row[]> {
  const { rows } = await h.owner.pool.query<Row>(
    'select id, owner_id, household_id, name, kind, color_index, custom_color, aliases from categories where system_key is null order by name, owner_id',
  );
  return rows;
}

const created = (r: { data: Record<string, unknown> }) =>
  (r.data as { category: { id: string; colorIndex: number | null; customColor: string | null } })
    .category;

describe('create_category / rename_category / delete_category via MCP', () => {
  it('Laura e Sandro criam "Card Games": as duas coexistem, cada uma do seu dono', async () => {
    const laura = await asUser(w.laura);
    const sandro = await asUser(w.sandro);
    const a = await callTool(laura, 'create_category', { name: 'Card Games' });
    expect(a.isError, a.text).toBe(false);
    expect(a.text).toBe(
      'Categoria criada: Card Games · despesa · Pessoal · sem apelidos. Ela está sem cor; dá para escolher uma cor pela tela Categorias do app.',
    );
    const b = await callTool(sandro, 'create_category', { name: 'Card Games' });
    expect(b.isError, b.text).toBe(false);
    const rows = await customCategories();
    const owners = (list: (string | null)[][]) => list.map((r) => r.join('|')).sort();
    expect(owners(rows.map((r) => [r.name, r.owner_id, r.household_id, r.kind]))).toEqual(
      owners([
        ['Card Games', w.laura.id, null, 'expense'],
        ['Card Games', w.sandro.id, null, 'expense'],
      ]),
    );
    // Criada pelo Claude nasce sem cor (neutra; Fase 5, opção C).
    for (const r of rows) expect([r.color_index, r.custom_color]).toEqual([null, null]);
    expect(created(a)).toMatchObject({ colorIndex: null, customColor: null });

    // Nome repetido (sem diferenciar maiúsculas) → "já existe", nada criado.
    const dup = await callTool(laura, 'create_category', { name: 'card games' });
    expect(dup.isError).toBe(false);
    expect(dup.text).toContain('Já existe a categoria pessoal de despesa "Card Games"');
    expect(dup.data).toMatchObject({ created: false });
    expect(await customCategories()).toHaveLength(2);

    // Receita com apelidos; o mesmo nome em outro tipo é outra categoria.
    const income = await callTool(laura, 'create_category', {
      name: 'Freelas',
      kind: 'income',
      aliases: ['Bico', 'freela extra'],
    });
    expect(income.text).toBe(
      'Categoria criada: Freelas · receita · Pessoal · apelidos: bico, freela extra. Ela está sem cor; dá para escolher uma cor pela tela Categorias do app.',
    );
  });

  it('Laura renomeia e exclui a dela; a do Sandro fica intacta', async () => {
    const laura = await asUser(w.laura);
    const sandro = await asUser(w.sandro);
    await callTool(laura, 'create_category', { name: 'Card Games' });
    const sandroCat = created(await callTool(sandro, 'create_category', { name: 'Card Games' }));

    const ren = await callTool(laura, 'rename_category', {
      category: 'Card Games',
      new_name: 'Jogos de cartas',
    });
    expect(ren.isError, ren.text).toBe(false);
    expect(ren.text).toContain('Categoria renomeada: "Card Games" → Jogos de cartas');
    expect((await customCategories()).map((r) => [r.name, r.owner_id])).toEqual([
      ['Card Games', w.sandro.id],
      ['Jogos de cartas', w.laura.id],
    ]);

    const del = await callTool(laura, 'delete_category', { category: 'Jogos de cartas' });
    expect(del.isError, del.text).toBe(false);
    expect(del.text).toBe(
      'Categoria excluída: "Jogos de cartas" (despesa, Pessoal). Ela não tinha lançamentos; orçamentos dela, se havia, foram apagados junto.',
    );
    const rows = await customCategories();
    expect(rows.map((r) => [r.id, r.name, r.owner_id])).toEqual([
      [sandroCat.id, 'Card Games', w.sandro.id],
    ]);
    // Sandro ainda lança nela (pela tela ou pelo Claude).
    const add = await callTool(sandro, 'add_transaction', {
      type: 'expense',
      amount_cents: 3500,
      category: 'Card Games',
      description: 'Booster',
      bank: 'nubank',
    });
    expect(add.text).toBe('Lançado: R$ 35,00 · Card Games · 24/11 · Pessoal · Nubank');
  });

  it('Sandro não renomeia/exclui categoria da Laura nem do casal (por nome ou id)', async () => {
    const laura = await asUser(w.laura);
    const sandro = await asUser(w.sandro);
    const lauraCat = created(await callTool(laura, 'create_category', { name: 'Só da Laura' }));
    const festa = await call(h.server, 'POST', '/api/categories', {
      cookie: w.laura.cookie,
      body: {
        context: 'household',
        householdId: w.casa,
        kind: 'expense',
        name: 'Festa',
        colorIndex: 2,
      },
    });
    expect(festa.statusCode).toBe(201);
    const festaId = festa.json<{ id: string }>().id;
    const { rows: casaRows } = await h.owner.pool.query<{ id: string }>(
      "select id from categories where household_id = $1 and system_key = 'groceries'",
      [w.casa],
    );
    const casaMercado = casaRows[0]?.id ?? '';
    const before = await customCategories();

    for (const tool of ['rename_category', 'delete_category'] as const) {
      const extra = tool === 'rename_category' ? { new_name: 'Invadida' } : {};
      // Categoria pessoal da Laura: invisível para o Sandro.
      for (const ref of ['Só da Laura', lauraCat.id]) {
        const r = await callTool(sandro, tool, { category: ref, ...extra });
        expect(r.isError, `${tool} ${ref}`).toBe(true);
        expect(r.text).toMatch(/não encontrada/);
      }
      // Categoria do casal: recusada com a explicação, por nome e por id.
      const byName = await callTool(sandro, tool, { category: 'Festa', ...extra });
      expect(byName.isError).toBe(true);
      expect(byName.text).toContain('é uma categoria do casal (Casa)');
      expect(byName.text).toContain('tela Categorias');
      for (const id of [festaId, casaMercado]) {
        const byId = await callTool(sandro, tool, { category: id, ...extra });
        expect(byId.isError, `${tool} ${id}`).toBe(true);
        expect(byId.text).toContain('categoria do casal');
      }
    }
    expect(await customCategories()).toEqual(before);
    const { rows } = await h.owner.pool.query<{ name: string }>(
      'select name from categories where id = $1',
      [casaMercado],
    );
    expect(rows[0]?.name).toBe('Mercado');
  });

  it('token read: as três tools de categoria são recusadas sem mudar nada', async () => {
    const write = await asUser(w.sandro);
    await callTool(write, 'create_category', { name: 'Card Games' });
    const before = await customCategories();
    const read = await asUser(w.sandro, ['read']);
    for (const [tool, args] of [
      ['create_category', { name: 'Outra' }],
      ['rename_category', { category: 'Card Games', new_name: 'X' }],
      ['delete_category', { category: 'Card Games' }],
    ] as const) {
      const r = await callTool(read, tool, args);
      expect(r.isError, tool).toBe(true);
      expect(r.text).toContain('só permissão de leitura');
    }
    expect(await customCategories()).toEqual(before);
  });

  it('regra de exclusão: com lançamentos ou padrão → não exclui; orçamentos vão junto', async () => {
    const sandro = await asUser(w.sandro);
    await callTool(sandro, 'create_category', { name: 'Card Games' });
    await callTool(sandro, 'add_transaction', {
      type: 'expense',
      amount_cents: 3500,
      category: 'Card Games',
      description: 'Booster',
      bank: 'nubank',
    });
    const withTx = await callTool(sandro, 'delete_category', { category: 'Card Games' });
    expect(withTx.isError).toBe(true);
    expect(withTx.text).toContain('tem lançamentos, então não pode ser excluída');
    expect(withTx.text).toContain('arquivá-la pela tela Categorias');

    const pets = await callTool(sandro, 'delete_category', { category: 'Pets' });
    expect(pets.isError).toBe(true);
    expect(pets.text).toContain('categoria padrão do Finanças e não pode ser excluída');

    const bike = created(await callTool(sandro, 'create_category', { name: 'Bike' }));
    const budget = await callTool(sandro, 'set_budget', { category: 'Bike', amount_cents: 20000 });
    expect(budget.isError, budget.text).toBe(false);
    const del = await callTool(sandro, 'delete_category', { category: 'Bike' });
    expect(del.isError, del.text).toBe(false);
    const { rows } = await h.owner.pool.query('select 1 from budgets where category_id = $1', [
      bike.id,
    ]);
    expect(rows).toHaveLength(0);
    expect((await customCategories()).map((r) => r.name)).toEqual(['Card Games']);
  });
});
