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
  recurringForecastSchema,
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
