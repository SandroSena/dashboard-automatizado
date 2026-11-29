import {
  BANK_LABELS,
  bankSchema,
  type Bank,
  type BankFilter,
  type PaymentMethod,
  type TransactionType,
} from '@repo/shared';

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

/** Rótulos dos bancos (lista fixa do contrato: Bradesco, Itaú, Nubank, Outros). */
export const BANK_LABEL: Readonly<Record<Bank, string>> = BANK_LABELS;
/** Ordem fixa dos bancos (botões do formulário, filtro e desempate do bloco do painel). */
export const BANKS: readonly Bank[] = bankSchema.options;
/**
 * Banco na linha de um lançamento, ao lado da categoria: "Outros" vira "Outro banco" — "Outros ·
 * Outros" (categoria e banco) parecia repetido (auditoria B8). Filtros e formulário seguem
 * com `BANK_LABEL`.
 */
export const bankLineLabel = (bank: Bank): string =>
  bank === 'other' ? 'Outro banco' : BANK_LABEL[bank];
/** Lançamento pessoal antigo, de antes do campo Banco (só no filtro e no bloco do painel). */
export const BANK_NONE_LABEL = 'Sem banco';

/** Banco na URL (pt-BR): `banco=bradesco|itau|nubank|outros|sem`. */
export const BANK_URL_VALUES = ['bradesco', 'itau', 'nubank', 'outros', 'sem'] as const;
export type BankUrlValue = (typeof BANK_URL_VALUES)[number];

const BANK_FROM_URL: Readonly<Record<BankUrlValue, BankFilter>> = {
  bradesco: 'bradesco',
  itau: 'itau',
  nubank: 'nubank',
  outros: 'other',
  sem: 'none',
};

/** `banco` da URL → filtro `bank` da API (`outros` → `other`, `sem` → `none`). */
export const bankFilterFromUrl = (value: BankUrlValue): BankFilter => BANK_FROM_URL[value];

/** Banco (ou `null` = sem banco) → valor de `banco` na URL. */
export function bankUrlValue(bank: Bank | null): BankUrlValue {
  if (bank === null) return 'sem';
  return bank === 'other' ? 'outros' : bank;
}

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

/** Nome para listas: a descrição com a parcela no fim ("Fone de ouvido (2/3)"), sem repetir. */
export function displayDescription(t: {
  description: string;
  installment: { number: number; total: number } | null;
}): string {
  return t.installment
    ? `${baseDescription(t)} (${String(t.installment.number)}/${String(t.installment.total)})`
    : t.description;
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
