import { z } from 'zod';

/** Valor monetário em centavos (inteiro). Nunca usar float para dinheiro. */
export const centsSchema = z.number().int();
export type Cents = z.infer<typeof centsSchema>;

/** Valor positivo em centavos (ex.: valor de uma transação; o tipo define o sinal). */
export const positiveCentsSchema = centsSchema.positive();

/** Data civil ISO 8601 (YYYY-MM-DD), sem fuso. */
export const isoDateSchema = z.iso.date();
export type IsoDate = z.infer<typeof isoDateSchema>;

export const transactionTypeSchema = z.enum(['expense', 'income']);
export type TransactionType = z.infer<typeof transactionTypeSchema>;

export const paymentMethodSchema = z.enum([
  'pix',
  'debit',
  'credit',
  'cash',
  'boleto',
  'transfer',
  'other',
]);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

/**
 * Banco do lançamento **pessoal** (lista fixa). Rótulos pt-BR: Bradesco, Itaú, Nubank, Outros.
 * Obrigatório em lançamentos pessoais novos; lançamentos do casal nunca têm banco (`null`), nem os
 * pessoais antigos (anteriores ao campo).
 */
export const bankSchema = z.enum(['bradesco', 'itau', 'nubank', 'other']);
export type Bank = z.infer<typeof bankSchema>;

/** Rótulos pt-BR dos bancos. */
export const BANK_LABELS: Readonly<Record<Bank, string>> = {
  bradesco: 'Bradesco',
  itau: 'Itaú',
  nubank: 'Nubank',
  other: 'Outros',
};

/** Filtro por banco nas listagens: um dos bancos ou `none` (lançamentos antigos, sem banco). */
export const bankFilterSchema = z.enum([...bankSchema.options, 'none']);
export type BankFilter = z.infer<typeof bankFilterSchema>;

/** Mês civil `YYYY-MM`. */
export const yearMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use o formato AAAA-MM');
export type YearMonth = z.infer<typeof yearMonthSchema>;
