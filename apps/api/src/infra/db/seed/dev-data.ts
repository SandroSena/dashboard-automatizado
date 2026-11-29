/**
 * Dados de exemplo (set–nov/2026) coerentes com os mocks do design, compartilhados entre o
 * `db:seed` (desenvolvimento) e os testes de integração (números conferidos: gasto pessoal de
 * Sandro em nov = 891.347 centavos; "Laura deve R$ 612,35 para você").
 *
 * Roda com o papel dono (ignora RLS) — nunca em produção.
 */
import { randomUUIDv7 } from 'node:crypto';
import type pg from 'pg';
import { CivilDate } from '../../../domain/civil-date.js';
import { defaultCategoriesFor } from '../../../domain/default-categories.js';
import { Money } from '../../../domain/money.js';
import { planInstallments, type Bank, type PaymentMethod } from '../../../domain/transaction.js';

export const DEV_PASSWORD = 'senha-dev-financas';

type Ctx = { ownerId: string } | { householdId: string };
interface Row {
  on: string;
  desc: string;
  key: string;
  cents: number;
  pm: PaymentMethod;
  /** `null` = lançamento "antigo" (anterior ao campo banco). */
  bank: Bank | null;
  type?: 'income';
  paidBy?: 'sandro' | 'laura';
}

/**
 * Banco de exemplo dos pessoais pela forma de pagamento (variado). Outubro de Sandro fica sem
 * banco (simula antigos) e o casal nunca tem banco.
 */
const BANK_BY_METHOD: Record<PaymentMethod, Bank> = {
  credit: 'nubank',
  debit: 'itau',
  pix: 'bradesco',
  boleto: 'bradesco',
  transfer: 'itau',
  cash: 'other',
  other: 'other',
};

/** Banco da compra parcelada de exemplo (seguro do carro, no crédito). */
export const SEED_INSTALLMENT_BANK: Bank = 'nubank';

const e = (on: string, desc: string, key: string, cents: number, pm: PaymentMethod): Row => ({
  on,
  desc,
  key,
  cents,
  pm,
  bank: BANK_BY_METHOD[pm],
});
const inc = (on: string, desc: string, key: string, cents: number): Row => ({
  on,
  desc,
  key,
  cents,
  pm: 'transfer',
  bank: BANK_BY_METHOD.transfer,
  type: 'income',
});

/** Sandro, novembro/2026 — totais por categoria batem com os mocks. */
export const SANDRO_NOV: Row[] = [
  inc('2026-11-05', 'Salário', 'salary', 1_100_000),
  inc('2026-11-18', 'Projeto freelance', 'freelance', 148_000),
  // Moradia 2.850,00
  e('2026-11-05', 'Aluguel', 'housing', 240_000, 'pix'),
  e('2026-11-10', 'Condomínio', 'housing', 45_000, 'boleto'),
  // Mercado 1.342,18
  e('2026-11-02', 'iFood Mercado', 'groceries', 3_800, 'credit'),
  e('2026-11-12', 'Pão de Açúcar', 'groceries', 48_632, 'credit'),
  e('2026-11-15', 'Hortifruti', 'groceries', 12_500, 'pix'),
  e('2026-11-20', 'Carrefour', 'groceries', 41_286, 'debit'),
  e('2026-11-22', 'Pão de Açúcar', 'groceries', 28_000, 'credit'),
  // Restaurantes 912,35
  e('2026-11-03', 'Padaria', 'restaurants', 3_100, 'debit'),
  e('2026-11-08', 'Outback', 'restaurants', 21_475, 'credit'),
  e('2026-11-16', 'iFood', 'restaurants', 6_230, 'credit'),
  e('2026-11-19', 'Coco Bambu', 'restaurants', 26_840, 'credit'),
  e('2026-11-21', 'Almoços no trabalho', 'restaurants', 29_000, 'debit'),
  e('2026-11-23', 'iFood', 'restaurants', 4_590, 'credit'),
  // Transporte 784,90 (+ seguro 3/10 abaixo)
  e('2026-11-06', 'Posto Ipiranga', 'transport', 25_000, 'debit'),
  e('2026-11-13', 'Uber', 'transport', 4_200, 'credit'),
  e('2026-11-17', 'Estacionamento', 'transport', 14_200, 'debit'),
  e('2026-11-18', 'Uber', 'transport', 3_800, 'credit'),
  // Saúde 640,00
  e('2026-11-11', 'Consulta dermatologista', 'health', 35_000, 'pix'),
  e('2026-11-14', 'Drogasil', 'health', 21_455, 'debit'),
  e('2026-11-22', 'Drogasil', 'health', 7_545, 'debit'),
  // Lazer 498,70
  e('2026-11-09', 'Cinema', 'leisure', 9_870, 'credit'),
  e('2026-11-15', 'Show', 'leisure', 40_000, 'credit'),
  // Assinaturas 289,60
  e('2026-11-01', 'Academia', 'subscriptions', 14_990, 'credit'),
  e('2026-11-04', 'Netflix', 'subscriptions', 5_990, 'credit'),
  e('2026-11-04', 'YouTube Premium', 'subscriptions', 4_300, 'credit'),
  e('2026-11-07', 'Spotify', 'subscriptions', 2_190, 'credit'),
  e('2026-11-10', 'iCloud', 'subscriptions', 1_490, 'credit'),
  // Outros 1.595,74
  e('2026-11-04', 'Conserto do notebook', 'other', 64_574, 'credit'),
  e('2026-11-12', 'Taxa de cartório', 'other', 15_000, 'pix'),
  e('2026-11-14', 'Doação', 'other', 30_000, 'pix'),
  e('2026-11-20', 'Saque', 'other', 50_000, 'cash'),
];

/**
 * Sandro, outubro/2026 (comparação "vs out/26": gasto 8.550,00, recebido 13.000,00). Sem banco:
 * simula lançamentos antigos, anteriores ao campo.
 */
export const SANDRO_OCT: Row[] = (
  [
    inc('2026-10-05', 'Salário', 'salary', 1_100_000),
    inc('2026-10-20', 'Projeto freelance', 'freelance', 200_000),
    e('2026-10-05', 'Aluguel', 'housing', 240_000, 'pix'),
    e('2026-10-10', 'Condomínio', 'housing', 45_000, 'boleto'),
    e('2026-10-14', 'Pão de Açúcar', 'groceries', 150_000, 'credit'),
    e('2026-10-18', 'Restaurantes do mês', 'restaurants', 80_000, 'credit'),
    e('2026-10-09', 'Combustível', 'transport', 50_000, 'debit'),
    e('2026-10-21', 'Exames', 'health', 40_000, 'pix'),
    e('2026-10-25', 'Viagem de fim de semana', 'leisure', 60_000, 'credit'),
    e('2026-10-04', 'Assinaturas', 'subscriptions', 28_960, 'credit'),
    e('2026-10-28', 'Diversos', 'other', 129_750, 'debit'),
  ] satisfies Row[]
).map((r) => ({ ...r, bank: null }));

export const LAURA: Row[] = [
  inc('2026-10-05', 'Salário', 'salary', 950_000),
  inc('2026-11-05', 'Salário', 'salary', 950_000),
  e('2026-11-03', 'Livraria', 'education', 12_990, 'credit'),
  e('2026-11-09', 'Pilates', 'subscriptions', 32_000, 'pix'),
  e('2026-11-16', 'Presente da mãe', 'gifts', 18_900, 'credit'),
  e('2026-11-21', 'iFood', 'restaurants', 5_480, 'credit'),
];

/** Casal: Sandro pagou 1.387,10 e Laura 162,40 → "Laura deve R$ 612,35 para você". */
export const HOUSEHOLD: Row[] = (
  [
    { ...e('2026-10-12', 'Mercado do mês', 'groceries', 20_000, 'credit'), paidBy: 'sandro' },
    {
      ...e('2026-11-03', 'Pão de Açúcar — compra do mês', 'groceries', 64_270, 'credit'),
      paidBy: 'sandro',
    },
    { ...e('2026-11-07', 'Hortifruti', 'groceries', 7_400, 'pix'), paidBy: 'laura' },
    { ...e('2026-11-09', 'iFood — jantar', 'restaurants', 8_840, 'credit'), paidBy: 'laura' },
    { ...e('2026-11-10', 'Conta de luz', 'utilities', 28_900, 'boleto'), paidBy: 'sandro' },
    { ...e('2026-11-12', 'Internet', 'utilities', 12_990, 'debit'), paidBy: 'sandro' },
    { ...e('2026-11-15', 'Farmácia', 'health', 9_850, 'debit'), paidBy: 'sandro' },
    { ...e('2026-11-18', 'Gás', 'utilities', 13_500, 'pix'), paidBy: 'sandro' },
    { ...e('2026-11-22', 'Cinema', 'leisure', 9_200, 'credit'), paidBy: 'sandro' },
  ] satisfies Row[]
).map((r) => ({ ...r, bank: null })); // o casal nunca tem banco (só pessoal)

interface SeedRecurring {
  /** `casa` = recorrente do casal, criado (e pago) pelo Sandro. */
  who: 'sandro' | 'laura' | 'casa';
  desc: string;
  key: string;
  cents: number;
  pm: PaymentMethod;
  bank: Bank | null;
  day: number;
  next: string;
}

/**
 * Gastos recorrentes de exemplo (ADR 0027), criados em 20/11/2026 para automatizar a partir de
 * dezembro o que já foi lançado à mão em novembro: a 1ª cobrança é em dez/26, então nenhum
 * lançamento é gerado pelo seed e os números de nov/26 não mudam. O aluguel é pago por cada um
 * (a sua parte, pessoal) e a internet é do Sandro; o seguro residencial é do **casal**, criado
 * pelo Sandro (valor ímpar: a "sua metade" é R$ 44,88 para ele e R$ 44,87 para a Laura).
 */
export const SEED_RECURRING: readonly SeedRecurring[] = [
  {
    who: 'sandro',
    desc: 'Aluguel',
    key: 'housing',
    cents: 240_000,
    pm: 'pix',
    bank: 'bradesco',
    day: 5,
    next: '2026-12-05',
  },
  {
    who: 'sandro',
    desc: 'Netflix',
    key: 'subscriptions',
    cents: 5_990,
    pm: 'credit',
    bank: 'nubank',
    day: 4,
    next: '2026-12-04',
  },
  {
    who: 'sandro',
    desc: 'Internet',
    key: 'utilities',
    cents: 12_990,
    pm: 'debit',
    bank: 'itau',
    day: 12,
    next: '2026-12-12',
  },
  {
    who: 'laura',
    desc: 'Aluguel',
    key: 'housing',
    cents: 240_000,
    pm: 'pix',
    bank: 'bradesco',
    day: 5,
    next: '2026-12-05',
  },
  {
    who: 'laura',
    desc: 'Pilates',
    key: 'subscriptions',
    cents: 32_000,
    pm: 'pix',
    bank: 'bradesco',
    day: 9,
    next: '2026-12-09',
  },
  {
    who: 'casa',
    desc: 'Seguro residencial',
    key: 'housing',
    cents: 8_975,
    pm: 'credit',
    bank: null,
    day: 20,
    next: '2026-12-20',
  },
];
export const SEED_RECURRING_CREATED_ON = '2026-11-20';

export const BUDGETS_NOV = [
  ['restaurants', 70_000],
  ['subscriptions', 30_000],
  ['groceries', 150_000],
  ['transport', 110_000],
] as const;

export async function upsertUser(
  client: pg.ClientBase,
  email: string,
  displayName: string,
  passwordHash: string,
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `insert into users (id, email, display_name, email_verified) values ($1, $2, $3, true)
     on conflict (email) do update set display_name = excluded.display_name, updated_at = now()
     returning id`,
    [randomUUIDv7(), email, displayName],
  );
  const id = rows[0]?.id;
  if (!id) throw new Error('upsert de usuário falhou');
  await client.query(
    `insert into accounts (id, user_id, account_id, provider_id, password) values ($1, $2::uuid, $2::text, 'credential', $3)
     on conflict (provider_id, account_id) do update set password = excluded.password`,
    [randomUUIDv7(), id, passwordHash],
  );
  return id;
}

export async function ensureCategories(
  client: pg.ClientBase,
  ctx: Ctx,
): Promise<Map<string, string>> {
  const isPersonal = 'ownerId' in ctx;
  const col = isPersonal ? 'owner_id' : 'household_id';
  const value = isPersonal ? ctx.ownerId : ctx.householdId;
  for (const c of defaultCategoriesFor(isPersonal ? 'personal' : 'household')) {
    await client.query(
      `insert into categories (id, ${col}, kind, system_key, name, aliases, color_index)
       values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (${col}, system_key) where ${col} is not null and system_key is not null do nothing`,
      [randomUUIDv7(), value, c.kind, c.systemKey, c.name, c.aliases, c.colorIndex],
    );
  }
  const { rows } = await client.query<{ id: string; system_key: string }>(
    `select id, system_key from categories where ${col} = $1 and system_key is not null`,
    [value],
  );
  return new Map(rows.map((r) => [r.system_key, r.id]));
}

async function insertRows(
  client: pg.ClientBase,
  ctx: Ctx,
  cats: Map<string, string>,
  rows: readonly Row[],
  users: { sandro: string; laura: string },
  createdBy: string,
): Promise<void> {
  for (const r of rows) {
    const categoryId = cats.get(r.key);
    if (!categoryId) throw new Error(`categoria ${r.key} ausente`);
    await client.query(
      `insert into transactions (id, owner_id, household_id, type, amount_cents, occurred_on, description,
         payment_method, bank, category_id, paid_by_user_id, created_by_user_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        randomUUIDv7(),
        'ownerId' in ctx ? ctx.ownerId : null,
        'householdId' in ctx ? ctx.householdId : null,
        r.type ?? 'expense',
        r.cents,
        r.on,
        r.desc,
        r.pm,
        r.bank,
        categoryId,
        r.paidBy ? users[r.paidBy] : null,
        createdBy,
      ],
    );
  }
}

/**
 * (Re)cria os lançamentos, o parcelamento, o acerto e os orçamentos de exemplo (idempotente no
 * resultado). Garante as categorias padrão dos contextos.
 */
export async function applySampleData(
  client: pg.ClientBase,
  users: { sandro: string; laura: string },
  householdId: string,
): Promise<void> {
  const { sandro, laura } = users;
  const sandroCats = await ensureCategories(client, { ownerId: sandro });
  const lauraCats = await ensureCategories(client, { ownerId: laura });
  const casaCats = await ensureCategories(client, { householdId });

  // Recria os dados de exemplo (idempotente no resultado).
  await client.query('delete from transactions where owner_id = any($1) or household_id = $2', [
    [sandro, laura],
    householdId,
  ]);
  await client.query(
    'delete from recurring_expenses where owner_id = any($1) or household_id = $2',
    [[sandro, laura], householdId],
  );
  await client.query('delete from settlements where household_id = $1', [householdId]);
  await client.query('delete from budgets where owner_id = any($1) or household_id = $2', [
    [sandro, laura],
    householdId,
  ]);

  await insertRows(
    client,
    { ownerId: sandro },
    sandroCats,
    [...SANDRO_OCT, ...SANDRO_NOV],
    users,
    sandro,
  );
  await insertRows(client, { ownerId: laura }, lauraCats, LAURA, users, laura);
  await insertRows(client, { householdId }, casaCats, HOUSEHOLD, users, sandro);

  // Seguro do carro em 10x (set/26 → jun/27); nov = parcela 3/10 (R$ 312,90).
  const groupId = randomUUIDv7();
  for (const p of planInstallments(Money.ofCents(312_900), 10, CivilDate.parse('2026-09-08'))) {
    await client.query(
      `insert into transactions (id, owner_id, type, amount_cents, occurred_on, description, payment_method,
         bank, category_id, created_by_user_id, installment_group_id, installment_number, installment_total)
       values ($1, $2, 'expense', $3, $4, $5, 'credit', $9, $6, $2, $7, $8, 10)`,
      [
        randomUUIDv7(),
        sandro,
        p.amount.cents,
        p.occurredOn.toString(),
        `Seguro do carro (${p.number}/10)`,
        sandroCats.get('transport'),
        groupId,
        p.number,
        SEED_INSTALLMENT_BANK,
      ],
    );
  }

  // Acerto de outubro: Laura transferiu a parte dela do mercado (não é gasto).
  await client.query(
    `insert into settlements (id, household_id, from_user_id, to_user_id, amount_cents, settled_on, note, created_by_user_id)
     values ($1, $2, $3, $4, 10000, '2026-10-31', 'Acerto de outubro', $3)`,
    [randomUUIDv7(), householdId, laura, sandro],
  );

  for (const rec of SEED_RECURRING) {
    const personal = rec.who !== 'casa';
    const owner = rec.who === 'laura' ? laura : sandro;
    const cats = rec.who === 'casa' ? casaCats : rec.who === 'laura' ? lauraCats : sandroCats;
    await client.query(
      `insert into recurring_expenses (id, owner_id, household_id, description, amount_cents, category_id,
         payment_method, bank, day_of_month, starts_on, created_on, next_charge_on, created_by_user_id,
         created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, $11, $12, $13, $13)`,
      [
        randomUUIDv7(),
        personal ? owner : null,
        personal ? null : householdId,
        rec.desc,
        rec.cents,
        cats.get(rec.key),
        rec.pm,
        rec.bank,
        rec.day,
        SEED_RECURRING_CREATED_ON,
        rec.next,
        owner,
        `${SEED_RECURRING_CREATED_ON}T13:00:00Z`,
      ],
    );
  }

  for (const [key, cents] of BUDGETS_NOV) {
    await client.query(
      `insert into budgets (id, owner_id, category_id, month, amount_cents) values ($1, $2, $3, '2026-11-01', $4)`,
      [randomUUIDv7(), sandro, sandroCats.get(key), cents],
    );
  }
}
