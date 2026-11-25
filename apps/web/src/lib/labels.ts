import type { PaymentMethod, TransactionType } from '@repo/shared';

/** Rótulos pt-BR das formas de pagamento (o contrato usa ids em inglês). */
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  pix: 'Pix',
  debit: 'Débito',
  credit: 'Crédito',
  cash: 'Dinheiro',
  boleto: 'Boleto',
  transfer: 'Transferência',
  other: 'Outro',
};

export const PAYMENT_METHODS = Object.keys(PAYMENT_METHOD_LABEL) as PaymentMethod[];

export const TRANSACTION_TYPE_LABEL: Record<TransactionType, string> = {
  expense: 'Despesa',
  income: 'Receita',
};

/**
 * Descrição sem o "(3/10)" que alguns lançamentos parcelados já trazem no texto — a parcela é
 * mostrada à parte (selo), sem repetir.
 */
export function baseDescription(t: {
  description: string;
  installment: { number: number; total: number } | null;
}): string {
  return t.installment ? t.description.replace(/\s*\(\d+\/\d+\)\s*$/, '') : t.description;
}

/** Despesa com sinal negativo para exibir (o valor vem positivo + `type`). */
export const signedCents = (t: { type: TransactionType; amountCents: number }): number =>
  t.type === 'expense' ? -t.amountCents : t.amountCents;

/** Nomes de permissão do Claude, iguais em /autorizar e em Tokens (design-system §16). */
export const ACCESS_LABEL = { read: 'Só consultar', write: 'Consultar e lançar' } as const;
export const ACCESS_HINT = {
  read: 'Ver lançamentos, categorias, orçamentos e resumos.',
  write: 'Também lançar, alterar e excluir lançamentos, definir orçamentos e registrar acertos.',
} as const;
