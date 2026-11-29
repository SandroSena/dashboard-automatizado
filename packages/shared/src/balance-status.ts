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
 * lançamento pessoal ou o ponto de partida) até o **mês corrente** (São Paulo), inclusive. Não há
 * meses futuros: lançamentos com data depois do fim do mês corrente (ex.: parcelas de janeiro)
 * não entram em número nenhum.
 *
 * Mês corrente completo: real (data ≤ hoje) + previsto (lançamentos já existentes com data
 * futura no mês + cobranças de recorrentes pessoais ativos ainda não geradas no mês; o previsto
 * nunca é gravado).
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

/** Linha da tabela mês a mês (do início até o mês corrente, em ordem). */
export const balanceMonthSchema = z.object({
  month: yearMonthSchema,
  carryInCents: centsSchema,
  carryInSource: carryInSourceSchema,
  incomeCents: centsSchema,
  expenseCents: centsSchema,
  /** `carryInCents + incomeCents − expenseCents`. */
  closingCents: centsSchema,
  /** `current` = mês corrente (real + previsto); `past` = fechado. */
  status: z.enum(['past', 'current']),
  /** Houve receita lançada no mês (no corrente: real ou com data futura no mês). */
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

export const balanceStatusSchema = z.object({
  /** Hoje (São Paulo) e o mês corrente. */
  today: isoDateSchema,
  month: yearMonthSchema,
  /** Sem lançamento pessoal até o fim do mês, sem ponto de partida e sem recorrente a cair. */
  empty: z.boolean(),
  startingPoint: startingBalanceSchema.nullable(),
  /** Primeiro dia contado (dia seguinte ao ponto de partida ou o 1º lançamento); `null` se vazio. */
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
      /** Mês inteiro (real + previsto). */
      incomeCents: centsSchema,
      expenseCents: centsSchema,
      /** `false` → aviso "Nenhuma receita lançada em <mês> ainda". */
      hasIncome: z.boolean(),
      /** Já aconteceu (do 1º dia contado do mês até hoje). */
      happened: z.object({
        /** `null` = nada contado até hoje (ponto de partida é hoje). */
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
        /** `null` = hoje é o último dia do mês. */
        period: periodSchema.nullable(),
        /** Receitas futuras lançadas. */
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
        recurring: z.object({
          totalCents: centsSchema,
          count: countSchema,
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
        }),
      }),
      /** Menor saldo de fim de dia no mês (real + previsto); 1ª data em caso de empate. */
      lowest: z.object({ date: isoDateSchema, balanceCents: centsSchema }),
      /** Quando `lowest` < 0: 1º dia depois dele com saldo ≥ 0 no mês; `null` = não volta no mês. */
      recoversOn: isoDateSchema.nullable(),
    })
    .nullable(),
  /** Tabela mês a mês, do início até o mês corrente (`status` past|current). */
  months: z.array(balanceMonthSchema),
  /**
   * Série do mês corrente, um ponto por dia: do dia 1 (ou do dia do ponto de partida, se ele cai
   * neste mês) ao último dia. `real` até hoje; `projected` depois.
   */
  daily: z.array(balancePointSchema),
});
export type BalanceStatusDto = z.infer<typeof balanceStatusSchema>;
