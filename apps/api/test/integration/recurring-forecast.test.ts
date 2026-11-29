/**
 * "Previsto do mês" (ADR 0027, `GET /api/dashboard/recurring-forecast`) contra o Postgres real
 * (papel da API sem BYPASSRLS, RLS forçado): mês corrente antes/depois da cobrança, gerado e
 * cancelado não aparecem, começa depois, mês futuro, dia 31 em mês curto, mês passado, casal com
 * valor ímpar visto por cada membro, consolidado e isolamento (sessão, token, outro casal).
 * O "gasto até agora" é conferido contra o resumo/consolidado do painel (mesma regra).
 * "Hoje" começa em 24/11/2026; recorrentes do seed caem a partir de dezembro.
 */
import {
  consolidatedSchema,
  monthlySummarySchema,
  recurringChangeResponseSchema,
  recurringForecastDetailsSchema,
  recurringForecastSchema,
  type RecurringForecastDetailsDto,
  type RecurringForecastDto,
} from '@repo/shared';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Clock } from '../../src/application/ports/system.js';
import { createRecurringCharges } from '../../src/cleanup.js';
import {
  call,
  categoryId,
  createHarness,
  createToken,
  createWorld,
  type Person,
  type World,
} from '../support/harness.js';

let now = new Date('2026-11-24T15:00:00Z');
const clock: Clock = { now: () => now };
const at = (iso: string, time = '12:00'): void => {
  now = new Date(`${iso}T${time}:00-03:00`);
};

const h = createHarness({}, { clock });
let w: World;

beforeEach(async () => {
  at('2026-11-24');
  await h.reset();
  w = await createWorld(h);
});
afterAll(() => h.close());

const job = () => createRecurringCharges({ db: h.app.db, clock, log: { info: () => undefined } });

async function create(person: Person, body: Record<string, unknown>) {
  const res = await call(h.server, 'POST', '/api/recurring', { cookie: person.cookie, body });
  expect([res.statusCode, res.statusCode === 201 ? '' : res.body]).toEqual([201, '']);
  return recurringChangeResponseSchema.parse(res.json());
}

const personalRec = async (person: Person, extra: Record<string, unknown> = {}) =>
  create(person, {
    context: 'personal',
    description: 'Max',
    amountCents: 3_490,
    categoryId: await categoryId(h, { ownerId: person.id }, 'subscriptions'),
    bank: 'nubank',
    dayOfMonth: 26,
    ...extra,
  });

type Query = Record<string, string | boolean | undefined>;

async function forecast(person: Person, query: Query = {}): Promise<RecurringForecastDto> {
  const res = await call(h.server, 'GET', '/api/dashboard/recurring-forecast', {
    cookie: person.cookie,
    query,
  });
  expect([res.statusCode, res.statusCode === 200 ? '' : res.body]).toEqual([200, '']);
  return recurringForecastSchema.parse(res.json());
}

const household = (person: Person, month?: string) =>
  forecast(person, { context: 'household', householdId: w.casa, month });

async function summaryExpense(person: Person, query: Query): Promise<number> {
  const res = await call(h.server, 'GET', '/api/dashboard/summary', {
    cookie: person.cookie,
    query,
  });
  return monthlySummarySchema.parse(res.json()).expenseCents;
}

async function consolidated(person: Person, month?: string) {
  const res = await call(h.server, 'GET', '/api/dashboard/consolidated', {
    cookie: person.cookie,
    query: { month },
  });
  return consolidatedSchema.parse(res.json());
}

const lines = (f: RecurringForecastDto) =>
  f.items.map((i) => `${i.chargeOn} ${i.description} ${String(i.yourShareCents)}`);

describe('mês corrente', () => {
  it('antes da cobrança aparece; gasto até agora = o do resumo; dois totais', async () => {
    await personalRec(w.sandro);
    const f = await forecast(w.sandro);
    const spent = await summaryExpense(w.sandro, { context: 'personal' });
    expect(spent).toBeGreaterThan(0);
    expect(f).toMatchObject({
      context: 'personal',
      householdId: null,
      month: '2026-11',
      monthStatus: 'current',
      isPartialMonth: true,
      consolidated: false,
      forecastCents: 3_490,
      spentSoFarCents: spent,
      projectedTotalCents: spent + 3_490,
      yourShare: null,
    });
    expect(f.items).toHaveLength(1);
    expect(f.items[0]?.category.systemKey).toBe('subscriptions');
    expect(f.items[0]).toMatchObject({
      context: 'personal',
      householdId: null,
      description: 'Max',
      bank: 'nubank',
      chargeOn: '2026-11-26',
      amountCents: 3_490,
      yourShareCents: null,
    });
  });

  it('no dia, antes das 06:00 ainda aparece; depois da rotina vira gasto e sai do previsto', async () => {
    await personalRec(w.sandro);
    at('2026-11-26', '05:00');
    const before = await forecast(w.sandro);
    expect(lines(before)).toEqual(['2026-11-26 Max null']);
    at('2026-11-26', '06:00');
    await job().execute();
    const after = await forecast(w.sandro);
    expect(after.items).toEqual([]);
    expect(after.forecastCents).toBe(0);
    expect(after.spentSoFarCents).toBe(before.spentSoFarCents + 3_490);
    expect(after.projectedTotalCents).toBe(before.projectedTotalCents);
  });

  it('gerado na criação (hoje) e cancelado não aparecem; começa depois fica fora', async () => {
    const before = await forecast(w.sandro);
    expect(before.items).toEqual([]); // seed: tudo a partir de dezembro
    await personalRec(w.sandro, { dayOfMonth: 24 });
    const later = await personalRec(w.sandro, { description: 'Academia', dayOfMonth: 30 });
    await personalRec(w.sandro, { description: 'Curso', startsOn: '2027-01-10', dayOfMonth: 5 });
    const f = await forecast(w.sandro);
    expect(lines(f)).toEqual(['2026-11-30 Academia null']);
    expect(f.spentSoFarCents).toBe(before.spentSoFarCents + 3_490);
    const cancel = await call(h.server, 'POST', `/api/recurring/${later.recurring.id}/cancel`, {
      cookie: w.sandro.cookie,
    });
    expect(cancel.statusCode).toBe(200);
    expect((await forecast(w.sandro)).items).toEqual([]);
    expect(
      lines(await forecast(w.sandro, { month: '2027-01' })).filter((l) => l.includes('Curso')),
    ).toEqual([]);
    expect(
      lines(await forecast(w.sandro, { month: '2027-02' })).filter((l) => l.includes('Curso')),
    ).toEqual(['2027-02-05 Curso null']);
  });
});

describe('meses futuro e passado', () => {
  it('futuro: todas as do mês por data (dia 31 → 28/02); gasto = o já lançado (resumo)', async () => {
    await personalRec(w.sandro, { description: 'Condomínio', dayOfMonth: 31, amountCents: 90_000 });
    const dec = await forecast(w.sandro, { month: '2026-12' });
    expect(dec.monthStatus).toBe('future');
    expect(lines(dec)).toEqual([
      '2026-12-04 Netflix null',
      '2026-12-05 Aluguel null',
      '2026-12-12 Internet null',
      '2026-12-31 Condomínio null',
    ]);
    expect(dec.forecastCents).toBe(5_990 + 240_000 + 12_990 + 90_000);
    const decSpent = await summaryExpense(w.sandro, { context: 'personal', month: '2026-12' });
    expect(dec.spentSoFarCents).toBe(decSpent);
    expect(dec.projectedTotalCents).toBe(decSpent + dec.forecastCents);
    const feb = await forecast(w.sandro, { month: '2027-02' });
    expect(lines(feb).at(-1)).toBe('2027-02-28 Condomínio null');
  });

  it('o previsto de dezembro é exatamente o que a rotina gera', async () => {
    await personalRec(w.sandro, { description: 'Condomínio', dayOfMonth: 31, amountCents: 90_000 });
    const dec = await forecast(w.sandro, { month: '2026-12' });
    const casa = await household(w.sandro, '2026-12');
    at('2026-12-31', '07:00');
    await job().execute();
    const { rows } = await h.owner.pool.query<{ d: string; desc: string }>(
      `select occurred_on::text as d, description as desc from transactions
        where recurring_id is not null and occurred_on between '2026-12-01' and '2026-12-31'
          and (owner_id = $1 or household_id = $2) order by occurred_on, description`,
      [w.sandro.id, w.casa],
    );
    const expected = [...dec.items, ...casa.items]
      .map((i) => `${i.chargeOn} ${i.description}`)
      .sort();
    expect(rows.map((r) => `${r.d} ${r.desc}`).sort()).toEqual(expected);
    expect((await forecast(w.sandro, { month: '2026-12' })).items).toEqual([]);
  });

  it('passado: nada previsto; fim do mês = gasto real', async () => {
    const f = await forecast(w.sandro, { month: '2026-10' });
    const spent = await summaryExpense(w.sandro, { context: 'personal', month: '2026-10' });
    expect(f).toMatchObject({
      monthStatus: 'past',
      items: [],
      forecastCents: 0,
      spentSoFarCents: spent,
      projectedTotalCents: spent,
    });
  });
});

describe('casal e consolidado', () => {
  it('casal ímpar: quem criou (Sandro) arca com o centavo; cada membro vê a sua parte', async () => {
    const bySandro = await household(w.sandro, '2026-12');
    const byLaura = await household(w.laura, '2026-12');
    expect(lines(bySandro)).toEqual(['2026-12-20 Seguro residencial 4488']);
    expect(lines(byLaura)).toEqual(['2026-12-20 Seguro residencial 4487']);
    expect(bySandro.items[0]).toMatchObject({
      context: 'household',
      householdId: w.casa,
      bank: null,
    });
    for (const f of [bySandro, byLaura]) {
      expect(f.forecastCents).toBe(8_975);
      expect(f.spentSoFarCents).toBe(
        await summaryExpense(w.sandro, {
          context: 'household',
          householdId: w.casa,
          month: '2026-12',
        }),
      );
    }
    expect(bySandro.yourShare?.forecastCents).toBe(4_488);
    expect(byLaura.yourShare?.forecastCents).toBe(4_487);
    // Parte de cada um no gasto: a mesma regra do consolidado (householdShareCents).
    for (const [person, f] of [
      [w.sandro, bySandro],
      [w.laura, byLaura],
    ] as const) {
      const c = await consolidated(person, '2026-12');
      expect(f.yourShare).toEqual({
        recurringCents: f.yourShare?.recurringCents,
        scheduledCents: 0,
        forecastCents: f.yourShare?.forecastCents,
        spentSoFarCents: c.householdShareCents,
        projectedTotalCents: (f.yourShare?.forecastCents ?? 0) + c.householdShareCents,
      });
    }
    // Mês corrente: gasto do casal até hoje (sample data), sem previsto.
    const nov = await household(w.laura);
    const novConsolidated = await consolidated(w.laura);
    expect(nov.items).toEqual([]);
    expect(nov.yourShare?.spentSoFarCents).toBe(novConsolidated.householdShareCents);
  });

  it('consolidado: pessoais inteiros + parte de quem vê do casal; gasto = o do consolidado', async () => {
    const f = await forecast(w.sandro, { month: '2026-12', consolidated: true });
    expect(lines(f)).toEqual([
      '2026-12-04 Netflix null',
      '2026-12-05 Aluguel null',
      '2026-12-12 Internet null',
      '2026-12-20 Seguro residencial 4488',
    ]);
    const c = await consolidated(w.sandro, '2026-12');
    expect(f).toMatchObject({
      consolidated: true,
      forecastCents: 5_990 + 240_000 + 12_990 + 4_488,
      spentSoFarCents: c.totalExpenseCents,
      projectedTotalCents: c.totalExpenseCents + 5_990 + 240_000 + 12_990 + 4_488,
      yourShare: null,
    });
    const laura = await forecast(w.laura, { month: '2026-12', consolidated: true });
    expect(lines(laura)).toEqual([
      '2026-12-05 Aluguel null',
      '2026-12-09 Pilates null',
      '2026-12-20 Seguro residencial 4487',
    ]);
    // Sem o consolidado, o pessoal não traz o casal.
    expect(lines(await forecast(w.sandro, { month: '2026-12' }))).not.toContain(
      '2026-12-20 Seguro residencial 4488',
    );
  });
});

describe('isolamento', () => {
  it('cada um vê só os seus + do casal; outro casal → 404; sem sessão → 401; validação', async () => {
    await personalRec(w.sandro);
    const laura = await forecast(w.laura, { month: '2026-12' });
    expect(laura.items.map((i) => i.description)).toEqual(['Aluguel', 'Pilates']);
    expect((await forecast(w.laura)).items).toEqual([]); // o "Max" do Sandro nunca
    const ana = await forecast(w.ana, { month: '2026-12', consolidated: true });
    expect(ana.items).toEqual([]);

    for (const [person, householdId] of [
      [w.ana, w.casa],
      [w.sandro, w.ape],
    ] as const) {
      const res = await call(h.server, 'GET', '/api/dashboard/recurring-forecast', {
        cookie: person.cookie,
        query: { context: 'household', householdId },
      });
      expect(res.statusCode).toBe(404);
      expect(res.headers['content-type']).toContain('application/problem+json');
    }
    const anon = await call(h.server, 'GET', '/api/dashboard/recurring-forecast');
    expect(anon.statusCode).toBe(401);
    const bad = await call(h.server, 'GET', '/api/dashboard/recurring-forecast', {
      cookie: w.sandro.cookie,
      query: { context: 'household', householdId: w.casa, consolidated: true },
    });
    expect(bad.statusCode).toBe(400);
  });

  it('token pessoal read: só o scope do dono do token', async () => {
    await personalRec(w.sandro);
    const { token } = await createToken(h, w.laura, ['read']);
    const res = await call(h.server, 'GET', '/api/dashboard/recurring-forecast', {
      token,
      query: { consolidated: true },
    });
    expect(res.statusCode).toBe(200);
    expect(recurringForecastSchema.parse(res.json()).items).toEqual([]);
    const dec = await call(h.server, 'GET', '/api/dashboard/recurring-forecast', {
      token,
      query: { month: '2026-12', consolidated: true },
    });
    expect(
      recurringForecastSchema
        .parse(dec.json())
        .items.map((i) => i.description)
        .sort(),
    ).toEqual(['Aluguel', 'Pilates', 'Seguro residencial']);
  });
});

// ─── Revisão 2026-11-29: lançados com data futura no mês + "a conta completa" ─────────────

async function tx(person: Person, body: Record<string, unknown>): Promise<void> {
  const res = await call(h.server, 'POST', '/api/transactions', { cookie: person.cookie, body });
  expect([res.statusCode, res.statusCode === 201 ? '' : res.body]).toEqual([201, '']);
}

const personalExpense = async (
  person: Person,
  amountCents: number,
  occurredOn: string,
  extra: Record<string, unknown> = {},
) =>
  tx(person, {
    context: 'personal',
    type: 'expense',
    amountCents,
    categoryId: await categoryId(h, { ownerId: person.id }, 'groceries'),
    occurredOn,
    description: 'Mercado',
    bank: 'itau',
    paymentMethod: 'debit',
    ...extra,
  });

const householdExpense = async (person: Person, amountCents: number, occurredOn: string) =>
  tx(person, {
    context: 'household',
    householdId: w.casa,
    type: 'expense',
    amountCents,
    categoryId: await categoryId(h, { householdId: w.casa }, 'groceries'),
    occurredOn,
    description: 'Feira do casal',
    paidByUserId: person.id,
  });

async function details(person: Person, query: Query = {}): Promise<RecurringForecastDetailsDto> {
  const res = await call(h.server, 'GET', '/api/dashboard/recurring-forecast/details', {
    cookie: person.cookie,
    query,
  });
  expect([res.statusCode, res.statusCode === 200 ? '' : res.body]).toEqual([200, '']);
  return recurringForecastDetailsSchema.parse(res.json());
}

const sumCents = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const topTotals = (f: RecurringForecastDto | RecurringForecastDetailsDto) => ({
  recurringCents: f.recurringCents,
  scheduledCents: f.scheduledCents,
  forecastCents: f.forecastCents,
  spentSoFarCents: f.spentSoFarCents,
  projectedTotalCents: f.projectedTotalCents,
  yourShare: f.yourShare,
});

/** As listas fecham com os totais (sem corte) e com o resumo do bloco. */
function expectConsistent(d: RecurringForecastDetailsDto, f: RecurringForecastDto): void {
  expect(topTotals(d)).toEqual(topTotals(f));
  const unit = (i: { amountCents: number; yourShareCents: number | null }) =>
    d.context === 'personal' ? (i.yourShareCents ?? i.amountCents) : i.amountCents;
  for (const [group, total] of [
    [d.spent, d.spentSoFarCents],
    [d.scheduled, d.scheduledCents],
    [d.recurring, d.recurringCents],
  ] as const) {
    expect(group.truncated).toBe(false);
    expect(group.count).toBe(group.items.length);
    expect(group.totalCents).toBe(total);
    expect(sumCents(group.items.map(unit))).toBe(total);
    if (d.context === 'household') {
      expect(group.yourShareCents).toBe(sumCents(group.items.map((i) => i.yourShareCents ?? 0)));
    } else {
      expect(group.yourShareCents).toBeNull();
    }
  }
  expect(d.forecastCents).toBe(d.recurringCents + d.scheduledCents);
  expect(d.projectedTotalCents).toBe(d.spentSoFarCents + d.forecastCents);
  expect(d.recurring.items).toEqual(f.items);
}

describe('ainda vai cair: lançados com data depois de hoje (mês em andamento)', () => {
  it('parcela do dia 20 vista no dia 10 entra; avulsa futura entra; salário futuro não', async () => {
    at('2026-12-10');
    const base = await forecast(w.sandro);
    await personalExpense(w.sandro, 90_000, '2026-11-20', {
      description: 'Geladeira',
      paymentMethod: 'credit',
      installments: 3,
    }); // 300,00 em 20/11, 20/12 e 20/01
    await personalExpense(w.sandro, 4_500, '2026-12-28', { description: 'Farmácia' });
    await personalExpense(w.sandro, 2_000, '2026-12-10', { description: 'Padaria' }); // hoje
    await personalExpense(w.sandro, 7_000, '2027-01-02'); // depois do mês
    await tx(w.sandro, {
      context: 'personal',
      type: 'income',
      amountCents: 500_000,
      categoryId: await categoryId(h, { ownerId: w.sandro.id }, 'salary'),
      occurredOn: '2026-12-20',
      description: 'Salário',
      bank: 'itau',
    });
    const f = await forecast(w.sandro);
    expect(topTotals(f)).toEqual({
      recurringCents: base.recurringCents,
      scheduledCents: base.scheduledCents + 34_500,
      forecastCents: base.forecastCents + 34_500,
      spentSoFarCents: base.spentSoFarCents + 2_000,
      projectedTotalCents: base.projectedTotalCents + 36_500,
      yourShare: null,
    });
    // O resumo segue 1º..hoje: o previsto não entra em outro total.
    expect(await summaryExpense(w.sandro, { context: 'personal' })).toBe(f.spentSoFarCents);

    const d = await details(w.sandro);
    expectConsistent(d, f);
    const scheduled = d.scheduled.items.map(
      (i) => `${i.occurredOn} ${i.description} ${i.type} ${String(i.installment?.number ?? '-')}`,
    );
    expect(scheduled).toEqual(
      expect.arrayContaining(['2026-12-20 Geladeira expense 2', '2026-12-28 Farmácia expense -']),
    );
    expect(
      d.scheduled.items.every((i) => i.type === 'expense' && i.occurredOn > '2026-12-10'),
    ).toBe(true);
    expect(d.spent.items.every((i) => i.type === 'expense' && i.occurredOn <= '2026-12-10')).toBe(
      true,
    );
    expect(d.spent.items.map((i) => i.description)).toContain('Padaria');
    const dates = d.spent.items.map((i) => i.occurredOn);
    expect(dates).toEqual([...dates].sort());
    expect(d.spent.items.find((i) => i.description === 'Padaria')).toMatchObject({
      bank: 'itau',
      paymentMethod: 'debit',
      paidByUserId: null,
      yourShareCents: null,
      recurringId: null,
      installment: null,
    });
  });

  it('recorrente gerado aparece no gasto com recurringId', async () => {
    at('2026-12-10');
    const r = await personalRec(w.sandro, { description: 'Jornal', dayOfMonth: 10 }); // gera hoje
    const d = await details(w.sandro);
    expect(d.spent.items.find((i) => i.description === 'Jornal')?.recurringId).toBe(r.recurring.id);
    expect(d.recurring.items.map((i) => i.description)).not.toContain('Jornal');
  });

  it('mês futuro: "Já lançado" = tudo lançado no mês, nada agendado; passado: sem previsto', async () => {
    const dec = await details(w.sandro, { month: '2026-12' });
    const decForecast = await forecast(w.sandro, { month: '2026-12' });
    expectConsistent(dec, decForecast);
    expect(dec.scheduled).toMatchObject({ count: 0, totalCents: 0, items: [] });
    expect(dec.spent.totalCents).toBe(
      await summaryExpense(w.sandro, { context: 'personal', month: '2026-12' }),
    );
    const oct = await details(w.sandro, { month: '2026-10' });
    expectConsistent(oct, await forecast(w.sandro, { month: '2026-10' }));
    expect(oct).toMatchObject({ monthStatus: 'past', recurringCents: 0, scheduledCents: 0 });
    expect(oct.spent.count).toBeGreaterThan(0);
  });

  it('casal ímpar com data futura: cada um vê a sua metade (centavo com quem pagou)', async () => {
    at('2026-12-10');
    const baseSandro = await household(w.sandro);
    const baseLaura = await household(w.laura);
    await householdExpense(w.laura, 10_001, '2026-12-20');
    const bySandro = await household(w.sandro);
    const byLaura = await household(w.laura);
    expect(bySandro.scheduledCents).toBe(baseSandro.scheduledCents + 10_001);
    expect(bySandro.yourShare?.scheduledCents).toBe(
      (baseSandro.yourShare?.scheduledCents ?? 0) + 5_000,
    );
    expect(byLaura.yourShare?.scheduledCents).toBe(
      (baseLaura.yourShare?.scheduledCents ?? 0) + 5_001,
    );
    expect(bySandro.yourShare?.projectedTotalCents).toBe(
      (baseSandro.yourShare?.projectedTotalCents ?? 0) + 5_000,
    );
    for (const [person, f, share] of [
      [w.sandro, bySandro, 5_000],
      [w.laura, byLaura, 5_001],
    ] as const) {
      const d = await details(person, { context: 'household', householdId: w.casa });
      expectConsistent(d, f);
      const line = d.scheduled.items.find((i) => i.description === 'Feira do casal');
      expect(line).toMatchObject({
        context: 'household',
        householdId: w.casa,
        bank: null,
        paidByUserId: w.laura.id,
        amountCents: 10_001,
        yourShareCents: share,
      });
      // Só despesas do casal: nada pessoal de ninguém.
      expect([...d.spent.items, ...d.scheduled.items].every((i) => i.context === 'household')).toBe(
        true,
      );
    }
  });

  it('consolidado: pessoais inteiros + casal pela parte de quem vê; gasto = o do consolidado', async () => {
    at('2026-12-10');
    await householdExpense(w.laura, 10_001, '2026-12-20');
    await personalExpense(w.sandro, 3_000, '2026-12-22');
    const f = await forecast(w.sandro, { consolidated: true });
    const d = await details(w.sandro, { consolidated: true });
    expectConsistent(d, f);
    expect(f.spentSoFarCents).toBe((await consolidated(w.sandro)).totalExpenseCents);
    expect(
      d.scheduled.items
        .filter((i) => i.context === 'household')
        .every((i) => i.yourShareCents !== null),
    ).toBe(true);
    expect(d.scheduled.items.find((i) => i.description === 'Feira do casal')?.yourShareCents).toBe(
      5_000,
    );
    const plain = await forecast(w.sandro);
    expect(f.scheduledCents - plain.scheduledCents).toBe(
      sumCents(
        d.scheduled.items
          .filter((i) => i.context === 'household')
          .map((i) => i.yourShareCents ?? 0),
      ),
    );
  });
});

describe('isolamento da conta completa', () => {
  it('pessoais do outro membro nunca aparecem (pessoal, casal ou consolidado)', async () => {
    at('2026-12-10');
    await personalExpense(w.laura, 99_900, '2026-12-21', { description: 'Segredo da Laura' });
    await personalExpense(w.laura, 88_800, '2026-12-04', { description: 'Segredo da Laura' });
    await personalExpense(w.sandro, 77_700, '2026-12-22', { description: 'Segredo do Sandro' });
    const descriptions = (d: RecurringForecastDetailsDto) =>
      [...d.spent.items, ...d.scheduled.items, ...d.recurring.items].map((i) => i.description);
    for (const query of [
      {},
      { consolidated: true },
      { context: 'household', householdId: w.casa },
    ] as Query[]) {
      expect(descriptions(await details(w.sandro, query))).not.toContain('Segredo da Laura');
      expect(descriptions(await details(w.laura, query))).not.toContain('Segredo do Sandro');
    }
    const lauraOwn = await details(w.laura);
    expect(lauraOwn.scheduled.items.map((i) => i.description)).toContain('Segredo da Laura');
    expect(lauraOwn.spent.items.map((i) => i.description)).toContain('Segredo da Laura');
    const ana = await details(w.ana, { consolidated: true });
    expect(descriptions(ana)).toEqual([]);
    expect([ana.spentSoFarCents, ana.scheduledCents, ana.recurringCents]).toEqual([0, 0, 0]);
  });

  it('outro casal → 404; sem sessão → 401; consolidado no casal → 400; token só do dono', async () => {
    for (const [person, householdId] of [
      [w.ana, w.casa],
      [w.sandro, w.ape],
    ] as const) {
      const res = await call(h.server, 'GET', '/api/dashboard/recurring-forecast/details', {
        cookie: person.cookie,
        query: { context: 'household', householdId },
      });
      expect(res.statusCode).toBe(404);
      expect(res.headers['content-type']).toContain('application/problem+json');
    }
    const anon = await call(h.server, 'GET', '/api/dashboard/recurring-forecast/details');
    expect(anon.statusCode).toBe(401);
    const bad = await call(h.server, 'GET', '/api/dashboard/recurring-forecast/details', {
      cookie: w.sandro.cookie,
      query: { context: 'household', householdId: w.casa, consolidated: true },
    });
    expect(bad.statusCode).toBe(400);

    at('2026-12-10');
    await personalExpense(w.sandro, 77_700, '2026-12-22', { description: 'Segredo do Sandro' });
    const { token } = await createToken(h, w.laura, ['read']);
    const res = await call(h.server, 'GET', '/api/dashboard/recurring-forecast/details', {
      token,
      query: { consolidated: true },
    });
    expect(res.statusCode).toBe(200);
    const d = recurringForecastDetailsSchema.parse(res.json());
    expect(
      [...d.spent.items, ...d.scheduled.items].every(
        (i) => i.context === 'household' || i.createdByUserId === w.laura.id,
      ),
    ).toBe(true);
    expect(d.scheduled.items.map((i) => i.description)).not.toContain('Segredo do Sandro');
  });
});
