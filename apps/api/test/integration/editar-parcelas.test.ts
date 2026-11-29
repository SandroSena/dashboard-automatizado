/**
 * Edição em lote de parcelas (`PATCH /api/transactions/:id` com `scope` this/following/all e
 * `update_transaction` do MCP) contra o Postgres real (RLS ligado): só categoria, descrição,
 * forma, banco (pessoal) e quem pagou (casal) mudam em lote; valor/data/tipo só parcela a
 * parcela; tudo numa transação; isolamento por usuário e casal. "Hoje" = 24/11/2026.
 */
import type { Client } from '@modelcontextprotocol/client';
import {
  createTransactionResponseSchema,
  updateTransactionResponseSchema,
  type TransactionDto,
} from '@repo/shared';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  NOV_24_CLOCK,
  call,
  categoryId,
  createHarness,
  createToken,
  createWorld,
  type Person,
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

const BATCH_MESSAGE = 'Valor, data e tipo só podem ser alterados numa parcela por vez';

async function create(person: Person, body: Record<string, unknown>): Promise<TransactionDto[]> {
  const res = await call(h.server, 'POST', '/api/transactions', { cookie: person.cookie, body });
  expect([res.statusCode, res.statusCode === 201 ? '' : res.body]).toEqual([201, '']);
  return [...createTransactionResponseSchema.parse(res.json()).items];
}

/** TV de R$ 3.000 em 10x no Nubank (pessoal de `person`). */
const tv = async (person: Person, installments = 10) =>
  create(person, {
    context: 'personal',
    type: 'expense',
    amountCents: 300_000,
    categoryId: await categoryId(h, { ownerId: person.id }, 'shopping'),
    occurredOn: '2026-11-10',
    description: 'TV',
    paymentMethod: 'credit',
    bank: 'nubank',
    ...(installments ? { installments } : {}),
  });

/** Sofá do casal em 4x pago por Sandro. */
const sofa = async () =>
  create(w.sandro, {
    context: 'household',
    householdId: w.casa,
    type: 'expense',
    amountCents: 100_000,
    categoryId: await categoryId(h, { householdId: w.casa }, 'shopping'),
    occurredOn: '2026-11-10',
    description: 'Sofá',
    paidByUserId: w.sandro.id,
    installments: 4,
  });

const patch = (person: Person, id: string, body: Record<string, unknown>) =>
  call(h.server, 'PATCH', `/api/transactions/${id}`, { cookie: person.cookie, body });

interface Row {
  n: number;
  bank: string | null;
  description: string;
  category_id: string;
  payment_method: string | null;
  paid_by_user_id: string | null;
  amount_cents: string;
  occurred_on: string;
}

/** Parcelas do grupo pelo papel dono (sem RLS), na ordem. */
async function rows(groupId: string | undefined): Promise<Row[]> {
  const { rows: r } = await h.owner.pool.query<Row>(
    `select installment_number as n, bank, description, category_id, payment_method,
            paid_by_user_id, amount_cents::text, occurred_on::text
       from transactions where installment_group_id = $1 order by installment_number`,
    [groupId ?? ''],
  );
  return r;
}

/** Põe o sufixo "(n/t)" nas parcelas do grupo, como o seed ("Seguro do carro (3/10)"). */
async function withSuffix(groupId: string | undefined, base: string) {
  await h.owner.pool.query(
    `update transactions set description = $2 || ' (' || installment_number || '/' || installment_total || ')'
      where installment_group_id = $1`,
    [groupId ?? '', base],
  );
}
const suffixed = (base: string, from: number, total: number) =>
  Array.from(
    { length: total - from + 1 },
    (_, i) => `${base} (${String(i + from)}/${String(total)})`,
  );

const fill = <T>(n: number, v: T): T[] => Array.from({ length: n }, () => v);

describe('PATCH /api/transactions/:id com scope', () => {
  it('sem scope: muda o banco só desta parcela (updatedCount 1)', async () => {
    const parcels = await tv(w.sandro);
    const res = await patch(w.sandro, parcels[2]?.id ?? '', { bank: 'itau' });
    expect([res.statusCode, res.body]).toEqual([200, expect.any(String)]);
    const body = updateTransactionResponseSchema.parse(res.json());
    expect(body).toMatchObject({ id: parcels[2]?.id, bank: 'itau', updatedCount: 1 });
    expect((await rows(parcels[0]?.installment?.groupId)).map((r) => r.bank)).toEqual([
      ...fill(2, 'nubank'),
      'itau',
      ...fill(7, 'nubank'),
    ]);
  });

  it('scope=all: banco, descrição, categoria e forma em todas; valor e data intactos', async () => {
    const parcels = await tv(w.sandro);
    const before = await rows(parcels[0]?.installment?.groupId);
    const leisure = await categoryId(h, { ownerId: w.sandro.id }, 'leisure');
    const res = await patch(w.sandro, parcels[5]?.id ?? '', {
      scope: 'all',
      bank: 'itau',
      description: 'TV da sala',
      categoryId: leisure,
      paymentMethod: 'debit',
    });
    expect(res.statusCode, res.body).toBe(200);
    const body = updateTransactionResponseSchema.parse(res.json());
    expect(body).toMatchObject({
      id: parcels[5]?.id,
      updatedCount: 10,
      bank: 'itau',
      description: 'TV da sala',
      category: { id: leisure },
      installment: { number: 6, total: 10 },
    });
    const after = await rows(parcels[0]?.installment?.groupId);
    expect(after.map((r) => [r.bank, r.description, r.category_id, r.payment_method])).toEqual(
      fill(10, ['itau', 'TV da sala', leisure, 'debit']),
    );
    expect(after.map((r) => [r.amount_cents, r.occurred_on])).toEqual(
      before.map((r) => [r.amount_cents, r.occurred_on]),
    );
  });

  it('scope=following a partir da 3ª de 10: só 3..10', async () => {
    const parcels = await tv(w.sandro);
    const res = await patch(w.sandro, parcels[2]?.id ?? '', {
      scope: 'following',
      bank: 'bradesco',
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(updateTransactionResponseSchema.parse(res.json()).updatedCount).toBe(8);
    expect((await rows(parcels[0]?.installment?.groupId)).map((r) => r.bank)).toEqual([
      ...fill(2, 'nubank'),
      ...fill(8, 'bradesco'),
    ]);
  });

  it('descrição em lote mantém o "(n/t)" de cada parcela (com ou sem sufixo digitado)', async () => {
    const parcels = await tv(w.sandro);
    const group = parcels[0]?.installment?.groupId;
    await withSuffix(group, 'Seguro do carro');
    const res = await patch(w.sandro, parcels[2]?.id ?? '', {
      scope: 'all',
      description: 'Seguro auto (3/10)',
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(updateTransactionResponseSchema.parse(res.json()).description).toBe(
      'Seguro auto (3/10)',
    );
    expect((await rows(group)).map((r) => r.description)).toEqual(suffixed('Seguro auto', 1, 10));

    const plain = await patch(w.sandro, parcels[0]?.id ?? '', {
      scope: 'all',
      description: 'Seguro',
    });
    expect(plain.statusCode, plain.body).toBe(200);
    expect((await rows(group)).map((r) => r.description)).toEqual(suffixed('Seguro', 1, 10));

    const following = await patch(w.sandro, parcels[4]?.id ?? '', {
      scope: 'following',
      description: 'Seguro novo (5/10)',
    });
    expect(updateTransactionResponseSchema.parse(following.json()).updatedCount).toBe(6);
    expect((await rows(group)).map((r) => r.description)).toEqual([
      ...suffixed('Seguro', 1, 10).slice(0, 4),
      ...suffixed('Seguro novo', 5, 10),
    ]);
  });

  it('valor, data ou tipo com scope ≠ this → 422 (campo scope) e nada muda', async () => {
    const parcels = await tv(w.sandro, 3);
    for (const change of [{ amountCents: 100 }, { occurredOn: '2026-12-01' }, { type: 'income' }]) {
      for (const scope of ['all', 'following']) {
        const res = await patch(w.sandro, parcels[0]?.id ?? '', {
          scope,
          bank: 'itau',
          ...change,
        });
        expect(res.statusCode).toBe(422);
        expect(res.headers['content-type']).toContain('application/problem+json');
        expect(res.json()).toMatchObject({
          code: 'validation_failed',
          detail: BATCH_MESSAGE,
          errors: [{ path: 'scope', message: BATCH_MESSAGE }],
        });
      }
    }
    expect((await rows(parcels[0]?.installment?.groupId)).map((r) => r.bank)).toEqual(
      fill(3, 'nubank'),
    );
  });

  it('scope inválido → 400; só scope (nada para alterar) → 400', async () => {
    const parcels = await tv(w.sandro, 2);
    expect(
      (await patch(w.sandro, parcels[0]?.id ?? '', { scope: 'todas', bank: 'itau' })).statusCode,
    ).toBe(400);
    expect((await patch(w.sandro, parcels[0]?.id ?? '', { scope: 'all' })).statusCode).toBe(400);
  });

  it('atômico: uma parcela inválida no lote desfaz todas', async () => {
    const parcels = await tv(w.sandro, 4);
    // A 3ª vira receita (só ela); a categoria de despesa em lote falha nela.
    const salary = await categoryId(h, { ownerId: w.sandro.id }, 'salary');
    const asIncome = await patch(w.sandro, parcels[2]?.id ?? '', {
      type: 'income',
      categoryId: salary,
    });
    expect(asIncome.statusCode, asIncome.body).toBe(200);
    const leisure = await categoryId(h, { ownerId: w.sandro.id }, 'leisure');
    const res = await patch(w.sandro, parcels[0]?.id ?? '', {
      scope: 'all',
      categoryId: leisure,
      description: 'Nunca grava',
    });
    expect(res.statusCode).toBe(422);
    const after = await rows(parcels[0]?.installment?.groupId);
    expect(after.map((r) => r.description)).toEqual(fill(4, 'TV'));
  });

  it('não parcelado com scope=all → como this (valor permitido, updatedCount 1)', async () => {
    const [single] = await tv(w.sandro, 0);
    const res = await patch(w.sandro, single?.id ?? '', { scope: 'all', amountCents: 5_000 });
    expect(res.statusCode, res.body).toBe(200);
    expect(updateTransactionResponseSchema.parse(res.json())).toMatchObject({
      amountCents: 5_000,
      updatedCount: 1,
    });
  });

  it('casal: categoria e quem pagou em lote (Laura); banco no casal → 422', async () => {
    const parcels = await sofa();
    const housing = await categoryId(h, { householdId: w.casa }, 'housing');
    const res = await patch(w.laura, parcels[1]?.id ?? '', {
      scope: 'all',
      categoryId: housing,
      paidByUserId: w.laura.id,
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(updateTransactionResponseSchema.parse(res.json()).updatedCount).toBe(4);
    const after = await rows(parcels[0]?.installment?.groupId);
    expect(after.map((r) => [r.category_id, r.paid_by_user_id, r.bank])).toEqual(
      fill(4, [housing, w.laura.id, null]),
    );

    const withBank = await patch(w.laura, parcels[1]?.id ?? '', { scope: 'all', bank: 'itau' });
    expect(withBank.statusCode).toBe(422);
    expect(JSON.stringify(withBank.json())).toContain('Lançamento do casal não tem banco');
  });

  it('casal: quem pagou em lote precisa ser membro (outro usuário → 422)', async () => {
    const parcels = await sofa();
    const res = await patch(w.sandro, parcels[0]?.id ?? '', {
      scope: 'all',
      paidByUserId: w.ana.id,
    });
    expect(res.statusCode).toBe(422);
    expect((await rows(parcels[0]?.installment?.groupId)).map((r) => r.paid_by_user_id)).toEqual(
      fill(4, w.sandro.id),
    );
  });

  it('isolamento: parcelas pessoais de outro usuário e do casal alheio → 404, nada muda', async () => {
    const mine = await tv(w.sandro, 3);
    const couple = await sofa();
    for (const other of [w.laura, w.ana]) {
      const res = await patch(other, mine[0]?.id ?? '', { scope: 'all', bank: 'itau' });
      expect(res.statusCode).toBe(404);
    }
    for (const outsider of [w.ana, w.bruno]) {
      const res = await patch(outsider, couple[0]?.id ?? '', {
        scope: 'all',
        description: 'invadido',
      });
      expect(res.statusCode).toBe(404);
    }
    const { token } = await createToken(h, w.laura, ['read', 'write']);
    const byToken = await call(h.server, 'PATCH', `/api/transactions/${mine[1]?.id ?? ''}`, {
      token,
      body: { scope: 'following', bank: 'itau' },
    });
    expect(byToken.statusCode).toBe(404);
    expect(
      (
        await call(h.server, 'PATCH', `/api/transactions/${mine[0]?.id ?? ''}`, {
          body: { scope: 'all', bank: 'itau' },
        })
      ).statusCode,
    ).toBe(401);

    expect((await rows(mine[0]?.installment?.groupId)).map((r) => r.bank)).toEqual(
      fill(3, 'nubank'),
    );
    expect((await rows(couple[0]?.installment?.groupId)).map((r) => r.description)).toEqual(
      fill(4, 'Sofá'),
    );
  });
});

describe('MCP update_transaction com scope (token pessoal)', () => {
  async function asUser(person: Person) {
    const { token } = await createToken(h, person, ['read', 'write']);
    const client = await mcpClient(h.server, token);
    open.push(client);
    return client;
  }

  it('all muda o banco de todas; following a partir da 3ª; valor em lote → erro', async () => {
    const parcels = await tv(w.sandro);
    const sandro = await asUser(w.sandro);
    const all = await callTool(sandro, 'update_transaction', {
      id: parcels[0]?.id,
      bank: 'itau',
      scope: 'all',
    });
    expect(all.isError, all.text).toBe(false);
    expect(all.text).toMatch(/^Alteradas 10 parcelas da compra: /);
    expect(all.data).toMatchObject({ updated_count: 10 });

    const following = await callTool(sandro, 'update_transaction', {
      id: parcels[2]?.id,
      bank: 'bradesco',
      scope: 'following',
    });
    expect(following.text).toMatch(/^Alteradas 8 parcelas da compra: /);
    expect((await rows(parcels[0]?.installment?.groupId)).map((r) => r.bank)).toEqual([
      ...fill(2, 'itau'),
      ...fill(8, 'bradesco'),
    ]);

    const amount = await callTool(sandro, 'update_transaction', {
      id: parcels[0]?.id,
      amount_cents: 100,
      scope: 'all',
    });
    expect(amount.isError).toBe(true);
    expect(amount.text).toContain(BATCH_MESSAGE);

    const one = await callTool(sandro, 'update_transaction', {
      id: parcels[0]?.id,
      description: 'TV 55',
    });
    expect(one.text).toMatch(/^Alterado: /);
  });

  it('descrição em lote pelo Claude mantém o "(n/t)" de cada parcela', async () => {
    const parcels = await tv(w.sandro);
    const group = parcels[0]?.installment?.groupId;
    await withSuffix(group, 'Seguro do carro');
    const sandro = await asUser(w.sandro);
    const r = await callTool(sandro, 'update_transaction', {
      id: parcels[2]?.id,
      description: 'Seguro auto (3/10)',
      scope: 'all',
    });
    expect(r.isError, r.text).toBe(false);
    expect((await rows(group)).map((x) => x.description)).toEqual(suffixed('Seguro auto', 1, 10));
    const f = await callTool(sandro, 'update_transaction', {
      id: parcels[7]?.id,
      description: 'Seguro final',
      scope: 'following',
    });
    expect(f.text).toMatch(/^Alteradas 3 parcelas da compra: /);
    expect((await rows(group)).map((x) => x.description)).toEqual([
      ...suffixed('Seguro auto', 1, 10).slice(0, 7),
      ...suffixed('Seguro final', 8, 10),
    ]);
  });

  it('isolamento: Laura e Ana não alteram parcelas de Sandro; Ana não altera o casal', async () => {
    const mine = await tv(w.sandro, 3);
    const couple = await sofa();
    for (const person of [w.laura, w.ana]) {
      const client = await asUser(person);
      const r = await callTool(client, 'update_transaction', {
        id: mine[0]?.id,
        bank: 'itau',
        scope: 'all',
      });
      expect(r.isError).toBe(true);
      expect(r.text).toContain('não encontrado');
    }
    const ana = await asUser(w.ana);
    const r = await callTool(ana, 'update_transaction', {
      id: couple[0]?.id,
      description: 'x',
      scope: 'all',
    });
    expect(r.isError).toBe(true);
    expect((await rows(mine[0]?.installment?.groupId)).map((x) => x.bank)).toEqual(
      fill(3, 'nubank'),
    );

    // Laura (membro) muda a categoria do casal em lote pelo Claude.
    const laura = await asUser(w.laura);
    const ok = await callTool(laura, 'update_transaction', {
      id: couple[0]?.id,
      category: 'Moradia',
      scope: 'all',
    });
    expect(ok.isError, ok.text).toBe(false);
    expect(ok.text).toMatch(/^Alteradas 4 parcelas da compra: /);
  });
});
