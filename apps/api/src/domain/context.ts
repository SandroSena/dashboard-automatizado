/** Contexto de um dado financeiro: exatamente um de dono (pessoal) ou casal. */
export type FinancialContext =
  | { readonly kind: 'personal'; readonly ownerId: string }
  | { readonly kind: 'household'; readonly householdId: string };

export const personalContext = (ownerId: string): FinancialContext => ({
  kind: 'personal',
  ownerId,
});

export const householdContext = (householdId: string): FinancialContext => ({
  kind: 'household',
  householdId,
});

export function sameContext(a: FinancialContext, b: FinancialContext): boolean {
  return a.kind === 'personal'
    ? b.kind === 'personal' && a.ownerId === b.ownerId
    : b.kind === 'household' && a.householdId === b.householdId;
}
