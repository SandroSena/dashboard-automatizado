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
