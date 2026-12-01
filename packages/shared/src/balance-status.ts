import { z } from 'zod';
import { categoryRefSchema } from './categories.js';
import { periodSchema } from './context.js';
import {
  bankSchema,
  centsSchema,
  isoDateSchema,
  positiveCentsSchema,
  yearMonthSchema,
} from './primitives.js';
import { transactionSchema } from './transactions.js';

/**
 * "Status financeiro" (ADR 0028) — `GET /api/dashboard/balance-status`. **Só pessoal** do usuário
 * logado (nunca a metade do casal nem nada de outra pessoa). Tudo vem pronto do servidor; o front
 * só exibe.
 *
 * Saldo **transportado**: para cada mês, `carryInCents` (fim do mês anterior) + receitas −
 * despesas = `closingCents`, que vira o `carryInCents` do mês seguinte — desde o início (primeiro
 * lançamento pessoal ou o ponto de partida) até o **próximo mês** (São Paulo), inclusive — só
 * **um** mês à frente (revisão de 2026-11-29 do ADR 0028). Lançamentos com data depois do fim do
 * próximo mês (ex.: parcelas de fevereiro vistas em novembro) não entram em número nenhum.
 *
 * Mês corrente completo: real (data ≤ hoje) + previsto (lançamentos já existentes com data
 * futura no mês + cobranças de recorrentes pessoais ativos ainda não geradas no mês: despesas
 * recorrentes como gasto previsto e — revisão 2026-12-01 — receitas recorrentes como receita
 * prevista). Próximo mês, todo previsto (`next`): veio = fim previsto do corrente + receitas e
 * despesas já lançadas com data nele ± cobranças dos recorrentes pessoais ativos daquele mês. O
 * previsto nunca é gravado.
 *
 * Em cada um dos dois meses: `monthResultCents` = receitas − despesas (com os recorrentes), sem o
 * saldo anterior; `carryInCents + monthResultCents = closingCents`. "Hoje", a série `daily`, o
 * ponto mais baixo e `recoversOn` são **só do mês corrente**.
 */

/** Ponto de partida (Preferências): o valor vale para o **fim** de `date`. */
export const startingBalanceSchema = z.object({
  date: isoDateSchema,
  /** Com sinal: positivo = "tinha dinheiro"; negativo = "estava devendo". */
  amountCents: centsSchema,
  updatedAt: z.iso.datetime({ offset: true }),
});
export type StartingBalanceDto = z.infer<typeof startingBalanceSchema>;

/** `GET /api/me/starting-balance` — `startingBalance: null` = não definido. */
export const startingBalanceResponseSchema = z.object({
  startingBalance: startingBalanceSchema.nullable(),
});
export type StartingBalanceResponse = z.infer<typeof startingBalanceResponseSchema>;

/** Teto do |valor| do ponto de partida: R$ 100 milhões (igual ao CHECK do banco). */
export const STARTING_BALANCE_MAX_ABS_CENTS = 10_000_000_000;

/** `PUT /api/me/starting-balance` — `date` até hoje (São Paulo; futuro → 422). */
export const setStartingBalanceBodySchema = z.object({
  date: isoDateSchema,
  amountCents: centsSchema.min(-STARTING_BALANCE_MAX_ABS_CENTS).max(STARTING_BALANCE_MAX_ABS_CENTS),
});
export type SetStartingBalanceBody = z.infer<typeof setStartingBalanceBodySchema>;

/** De onde veio o "veio de …" do mês: ponto de partida, fim do mês anterior ou zero (início). */
export const carryInSourceSchema = z.enum(['starting_point', 'previous_month', 'none']);
export type CarryInSource = z.infer<typeof carryInSourceSchema>;

const countSchema = z.number().int().min(0);

/** Linha da tabela mês a mês (do início até o próximo mês, em ordem). */
export const balanceMonthSchema = z.object({
  month: yearMonthSchema,
  carryInCents: centsSchema,
  carryInSource: carryInSourceSchema,
  incomeCents: centsSchema,
  expenseCents: centsSchema,
  /** `carryInCents + incomeCents − expenseCents`. */
  closingCents: centsSchema,
  /** Resultado do mês: `incomeCents − expenseCents` (sem o saldo anterior). */
  monthResultCents: centsSchema,
  /**
   * `past` = fechado; `current` = mês corrente (real + previsto); `next` = próximo mês (todo
   * previsto; sempre a última linha).
   */
  status: z.enum(['past', 'current', 'next']),
  /**
   * Houve receita no mês (lançada — real ou com data futura — ou receita recorrente prevista;
   * `incomeCents` já inclui as receitas recorrentes previstas no corrente e no próximo).
   */
  hasIncome: z.boolean(),
});
export type BalanceMonthDto = z.infer<typeof balanceMonthSchema>;

/** Ponto do gráfico dia a dia (saldo no fim do dia). */
export const balancePointSchema = z.object({
  date: isoDateSchema,
  balanceCents: centsSchema,
  /** `real` = até hoje (só o que aconteceu); `projected` = depois de hoje (inclui o previsto). */
  kind: z.enum(['real', 'projected']),
});
export type BalancePointDto = z.infer<typeof balancePointSchema>;

const futureTransactionsSchema = z.object({
  totalCents: centsSchema,
  count: countSchema,
  /** Por data (asc); no máximo 100 (`count`/`totalCents` são sempre de todos). */
  items: z.array(transactionSchema),
});

/**
 * Cobranças de recorrentes ainda não geradas (previsto; nunca gravado). O mesmo formato serve
 * para despesas recorrentes (`recurring`) e receitas recorrentes (`recurringIncome`).
 */
const pendingRecurringSchema = z.object({
  totalCents: centsSchema,
  count: countSchema,
  /** Por data (asc); no máximo 100 (`count`/`totalCents` são sempre de todos). */
  items: z.array(
    z.object({
      recurringId: z.uuid(),
      description: z.string(),
      category: categoryRefSchema,
      bank: bankSchema.nullable(),
      chargeOn: isoDateSchema,
      amountCents: positiveCentsSchema,
    }),
  ),
});

/**
 * Próximo mês (todo previsto, só pessoal). `carryInCents` = `current.closingCents`;
 * `expenseCents` = `expenses.totalCents + recurring.totalCents`; `incomeCents` =
 * `income.totalCents + recurringIncome.totalCents`; `monthResultCents` =
 * `incomeCents − expenseCents`; `closingCents` = `carryInCents + monthResultCents`.
 */
export const balanceNextMonthSchema = z.object({
  month: yearMonthSchema,
  /** Dias contados (o mês inteiro; se tudo começa nele, do 1º lançamento ao fim). */
  period: periodSchema,
  /** "Veio de <mês corrente>": o fim previsto do mês corrente. */
  carryInCents: centsSchema,
  /** Receitas já lançadas com data no mês + receitas recorrentes previstas no mês. */
  incomeCents: centsSchema,
  /** Receitas já lançadas com data no mês (= `income.totalCents`; sem as recorrentes). */
  launchedIncomeCents: centsSchema,
  /** Despesas já lançadas + recorrentes do mês. */
  expenseCents: centsSchema,
  /** Despesas já lançadas com data no mês (= `expenses.totalCents`; sem os recorrentes). */
  launchedExpenseCents: centsSchema,
  /** Resultado do mês (receitas − despesas, sem o saldo anterior). */
  monthResultCents: centsSchema,
  /** Saldo previsto no fim do mês. */
  closingCents: centsSchema,
  /** `false` → aviso "Nenhuma receita lançada em <mês> ainda" (receita recorrente conta). */
  hasIncome: z.boolean(),
  /** Receitas já lançadas com data no mês (ex.: salário do dia 15). */
  income: futureTransactionsSchema,
  /** Despesas já lançadas com data no mês (parcelas e outras). */
  expenses: futureTransactionsSchema,
  /**
   * Cobranças dos recorrentes pessoais ativos no mês, pela mesma agenda do "Previsto do mês"
   * (respeita início e cancelamento; mês curto → último dia).
   */
  recurring: pendingRecurringSchema,
  /** Cobranças das **receitas** recorrentes pessoais ativas no mês (ex.: salário fixo). */
  recurringIncome: pendingRecurringSchema,
});
export type BalanceNextMonthDto = z.infer<typeof balanceNextMonthSchema>;

export const balanceStatusSchema = z.object({
  /** Hoje (São Paulo) e o mês corrente. */
  today: isoDateSchema,
  month: yearMonthSchema,
  /**
   * Sem lançamento pessoal até o fim do **próximo** mês, sem ponto de partida e sem recorrente a
   * cair no corrente nem no próximo.
   */
  empty: z.boolean(),
  startingPoint: startingBalanceSchema.nullable(),
  /**
   * Primeiro dia contado (dia seguinte ao ponto de partida ou o 1º lançamento; pode estar no
   * próximo mês — então o corrente aparece zerado); `null` se vazio.
   */
  countedFrom: isoDateSchema.nullable(),
  /** Mês corrente; `null` só quando `empty`. */
  current: z
    .object({
      month: yearMonthSchema,
      /** "Veio de <mês anterior>" (ou o ponto de partida, se ele está no fim do mês anterior ou neste mês). */
      carryInCents: centsSchema,
      carryInSource: carryInSourceSchema,
      /** Saldo no fim de hoje: `carryInCents` + o que já aconteceu. */
      todayBalanceCents: centsSchema,
      /** Saldo previsto no último dia do mês (real + previsto). */
      closingCents: centsSchema,
      /**
       * Mês inteiro (real + previsto): receitas lançadas (`launchedIncomeCents`) + receitas
       * recorrentes ainda não geradas (`upcoming.recurringIncome.totalCents`).
       */
      incomeCents: centsSchema,
      expenseCents: centsSchema,
      /**
       * Resultado do mês inteiro: `incomeCents − expenseCents` (com os recorrentes que ainda vão
       * cair), sem o saldo anterior; `carryInCents + monthResultCents = closingCents`.
       */
      monthResultCents: centsSchema,
      /**
       * Despesas lançadas no mês inteiro (já aconteceu + com data futura no mês), sem os
       * recorrentes a cair: `expenseCents = launchedExpenseCents + upcoming.recurring.totalCents`.
       */
      launchedExpenseCents: centsSchema,
      /**
       * Receitas lançadas no mês inteiro (já entraram + com data futura no mês), sem as receitas
       * recorrentes a cair: `incomeCents = launchedIncomeCents + upcoming.recurringIncome.totalCents`.
       */
      launchedIncomeCents: centsSchema,
      /** `false` → aviso "Nenhuma receita lançada em <mês> ainda" (receita recorrente conta). */
      hasIncome: z.boolean(),
      /**
       * Receitas lançadas no mês inteiro (dias contados: as que já entraram e as com data futura),
       * mesmo formato e limite do `next.income`; `totalCents = launchedIncomeCents`.
       */
      income: futureTransactionsSchema,
      /** Despesas lançadas no mês inteiro; `totalCents = launchedExpenseCents`. */
      expenses: futureTransactionsSchema,
      /** Já aconteceu (do 1º dia contado do mês até hoje). */
      happened: z.object({
        /** `null` = nada contado até hoje (ponto de partida é hoje, ou tudo começa no próximo mês). */
        period: periodSchema.nullable(),
        incomeCents: centsSchema,
        incomeCount: countSchema,
        expenseCents: centsSchema,
        expenseCount: countSchema,
        /** Quantas das despesas foram lançadas por um recorrente ("1 deles recorrente"). */
        recurringExpenseCount: countSchema,
      }),
      /** Ainda vai acontecer (de amanhã ao fim do mês). */
      upcoming: z.object({
        /** `null` = hoje é o último dia do mês (ou tudo começa no próximo mês). */
        period: periodSchema.nullable(),
        /** Receitas futuras lançadas + receitas recorrentes ainda não geradas. */
        incomeCents: centsSchema,
        /** Despesas futuras lançadas + recorrentes ainda não gerados. */
        expenseCents: centsSchema,
        /** Receitas já lançadas com data futura no mês (ex.: salário). */
        futureIncome: futureTransactionsSchema,
        /** Despesas já lançadas com data futura no mês (parcelas e outras). */
        futureExpenses: futureTransactionsSchema,
        /**
         * Cobranças de recorrentes pessoais ativos ainda não geradas no mês (previsto; nunca
         * gravado). Uma cobrança de hoje (ou já vencida) ainda não gerada pela rotina das 06:00
         * aparece aqui e entra na série no dia seguinte (no último dia do mês, no próprio dia).
         */
        recurring: pendingRecurringSchema,
        /**
         * Receitas recorrentes pessoais ativas ainda não geradas no mês (receita prevista; mesma
         * agenda e mesma regra de "hoje ainda não gerado" das despesas recorrentes).
         */
        recurringIncome: pendingRecurringSchema,
      }),
      /** Menor saldo de fim de dia no mês (real + previsto); 1ª data em caso de empate. */
      lowest: z.object({ date: isoDateSchema, balanceCents: centsSchema }),
      /** Quando `lowest` < 0: 1º dia depois dele com saldo ≥ 0 no mês; `null` = não volta no mês. */
      recoversOn: isoDateSchema.nullable(),
    })
    .nullable(),
  /** Próximo mês (todo previsto); `null` só quando `empty`. */
  next: balanceNextMonthSchema.nullable(),
  /** Tabela mês a mês, do início até o próximo mês (`status` past|current|next). */
  months: z.array(balanceMonthSchema),
  /**
   * Série **só do mês corrente**, um ponto por dia: do dia 1 (ou do dia do ponto de partida, se
   * ele cai neste mês) ao último dia. `real` até hoje; `projected` depois.
   */
  daily: z.array(balancePointSchema),
});
export type BalanceStatusDto = z.infer<typeof balanceStatusSchema>;
