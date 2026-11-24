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

/** Mês civil `YYYY-MM`. */
export const yearMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use o formato AAAA-MM');
export type YearMonth = z.infer<typeof yearMonthSchema>;
