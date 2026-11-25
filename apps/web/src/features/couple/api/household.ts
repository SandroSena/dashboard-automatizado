import {
  createInviteResponseSchema,
  householdBalanceSchema,
  householdResponseSchema,
  leaveHouseholdResponseSchema,
  listSettlementsResponseSchema,
  settlementSchema,
  spendingByMemberSchema,
  type HouseholdBalanceDto,
  type SettlementDto,
  type SpendingByMemberDto,
} from '@repo/shared';
import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
import type { createSettlementBodySchema } from '@repo/shared';
import { queryRoots } from '@/lib/api/keys';
import { apiRequest, isApiError } from '@/lib/api-client';
import { toSearch } from '@/lib/finance-context';

export type CreateSettlementBody = z.input<typeof createSettlementBodySchema>;

export const householdKeys = {
  all: (id: string) => [...queryRoots.household, id] as const,
  balance: (id: string) => [...queryRoots.household, id, 'balance'] as const,
  settlements: (id: string) => [...queryRoots.household, id, 'settlements'] as const,
  spending: (id: string, params: SpendingParams) =>
    [...queryRoots.household, id, 'spending', params] as const,
};

export interface SpendingParams {
  from: string;
  to: string;
  categoryId?: string;
}

/** Saldo acumulado (devedor, credor, valor e papel de quem vê — a frase é montada aqui). */
export const balanceQueryOptions = (householdId: string) =>
  queryOptions({
    queryKey: householdKeys.balance(householdId),
    queryFn: ({ signal }): Promise<HouseholdBalanceDto> =>
      apiRequest(`/api/households/${householdId}/balance`, {
        schema: householdBalanceSchema,
        signal,
      }),
  });

export const settlementsQueryOptions = (householdId: string) =>
  queryOptions({
    queryKey: householdKeys.settlements(householdId),
    queryFn: ({ signal }): Promise<SettlementDto[]> =>
      apiRequest(`/api/households/${householdId}/settlements`, {
        schema: listSettlementsResponseSchema,
        signal,
      }).then((r) => r.items),
  });

/** Gastos por pessoa no intervalo de meses (KPIs, por categoria e mês a mês). */
export const spendingByMemberQueryOptions = (householdId: string, params: SpendingParams) =>
  queryOptions({
    queryKey: householdKeys.spending(householdId, params),
    queryFn: ({ signal }): Promise<SpendingByMemberDto> =>
      apiRequest(`/api/households/${householdId}/spending-by-member${toSearch({ ...params })}`, {
        schema: spendingByMemberSchema,
        signal,
      }),
  });

export function createHousehold(name: string) {
  return apiRequest('/api/households', {
    method: 'POST',
    body: { name },
    schema: householdResponseSchema,
  });
}

export function createInvite(householdId: string) {
  return apiRequest(`/api/households/${householdId}/invites`, {
    method: 'POST',
    body: {},
    schema: createInviteResponseSchema,
  });
}

export function registerSettlement(householdId: string, body: CreateSettlementBody) {
  return apiRequest(`/api/households/${householdId}/settlements`, {
    method: 'POST',
    body,
    schema: settlementSchema,
  });
}

export async function deleteSettlement(householdId: string, settlementId: string): Promise<void> {
  await apiRequest(`/api/households/${householdId}/settlements/${settlementId}`, {
    method: 'DELETE',
  });
}

export function leaveHousehold(householdId: string) {
  return apiRequest(`/api/households/${householdId}/leave`, {
    method: 'POST',
    body: {},
    schema: leaveHouseholdResponseSchema,
  });
}

/** 409 ao sair com saldo pendente: `meta` traz valor e direção (ADR 0019). */
export interface PendingBalance {
  amountCents: number;
  direction: 'you_owe' | 'owed_to_you';
  counterpartUserId: string | null;
}

export function pendingBalanceFrom(error: unknown): PendingBalance | undefined {
  if (!isApiError(error) || error.status !== 409) return undefined;
  const meta = error.problem.meta;
  if (meta?.reason !== 'balance_pending') return undefined;
  const { amountCents, direction, counterpartUserId } = meta;
  if (typeof amountCents !== 'number') return undefined;
  if (direction !== 'you_owe' && direction !== 'owed_to_you') return undefined;
  return {
    amountCents,
    direction,
    counterpartUserId: typeof counterpartUserId === 'string' ? counterpartUserId : null,
  };
}

/**
 * 409 `household_has_future_expenses` ao sair (ADR 0024): ainda há despesas do casal com data
 * futura (ex.: parcelas). `meta` traz as contagens, o total e até 10 compras pendentes.
 */
const futureExpensesMetaSchema = z.object({
  reason: z.literal('future_expenses'),
  purchaseCount: z.number().int(),
  expenseCount: z.number().int(),
  totalCents: z.number().int(),
  lastDate: z.iso.date(),
  purchases: z.array(
    z.object({
      installmentGroupId: z.string().nullable(),
      transactionId: z.string(),
      description: z.string(),
      paidByUserId: z.string().nullable(),
      count: z.number().int(),
      totalCents: z.number().int(),
      nextDate: z.iso.date(),
      lastDate: z.iso.date(),
    }),
  ),
});
export type FutureExpenses = z.infer<typeof futureExpensesMetaSchema>;

export function futureExpensesFrom(error: unknown): FutureExpenses | undefined {
  if (!isApiError(error) || error.status !== 409) return undefined;
  if (error.code !== 'household_has_future_expenses') return undefined;
  const parsed = futureExpensesMetaSchema.safeParse(error.problem.meta);
  return parsed.success ? parsed.data : undefined;
}
