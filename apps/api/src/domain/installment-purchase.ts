import type { CivilDate } from './civil-date.js';
import { NotFoundError } from './errors.js';
import { Money } from './money.js';
import type { Transaction } from './transaction.js';

/** Estado de uma parcela pelo dia civil de hoje (São Paulo). */
export type InstallmentStatus = 'past' | 'today' | 'upcoming';

export interface InstallmentLine {
  readonly transaction: Transaction;
  readonly number: number;
  readonly status: InstallmentStatus;
}

export interface InstallmentPurchase {
  readonly groupId: string;
  /** Parcela de referência (a de menor número ainda existente): descrição, categoria, contexto. */
  readonly reference: Transaction;
  readonly description: string;
  /** Nº de parcelas declarado na compra (`installment_total`). */
  readonly installmentTotal: number;
  /** Parcelas existentes, por número (pode haver menos que o declarado se alguma foi excluída). */
  readonly lines: readonly InstallmentLine[];
  /** Números de 1..N que não existem mais (parcela excluída), em ordem. */
  readonly missingNumbers: readonly number[];
  /** Soma exata das parcelas existentes. */
  readonly total: Money;
  /** Soma das parcelas com data ≤ hoje (a de hoje conta como já passou). */
  readonly paid: Money;
  /** total − pago = parcelas com data depois de hoje. */
  readonly remaining: Money;
}

/** Sufixo " (3/10)" que alguns lançamentos trazem na descrição de cada parcela. */
const NUMBER_SUFFIX = /\s*\(\s*\d{1,3}\s*\/\s*\d{1,3}\s*\)\s*$/;

/** Descrição da compra sem o sufixo de parcela ("Seguro do carro (3/10)" → "Seguro do carro"). */
export function installmentBaseDescription(description: string): string {
  const base = description.replace(NUMBER_SUFFIX, '').trim();
  return base.length > 0 ? base : description.trim();
}

/** A descrição termina com o sufixo de parcela ("… (3/10)")? */
export function hasInstallmentSuffix(description: string): boolean {
  return NUMBER_SUFFIX.test(description);
}

export function installmentStatus(date: CivilDate, today: CivilDate): InstallmentStatus {
  const c = date.compare(today);
  return c < 0 ? 'past' : c === 0 ? 'today' : 'upcoming';
}

/**
 * Compra parcelada inteira a partir das parcelas visíveis do grupo. Somas em centavos
 * inteiros (Money); "já pago" = parcelas com data até hoje (inclusive).
 */
export function summarizeInstallmentPurchase(
  parcels: readonly Transaction[],
  today: CivilDate,
): InstallmentPurchase {
  const lines = parcels
    .flatMap((transaction) =>
      transaction.props.installment
        ? [
            {
              transaction,
              number: transaction.props.installment.number,
              status: installmentStatus(transaction.props.occurredOn, today),
            },
          ]
        : [],
    )
    .sort((a, b) => a.number - b.number);
  const first = lines[0];
  const groupId = first?.transaction.props.installment?.groupId;
  if (
    !first ||
    !groupId ||
    lines.some((l) => l.transaction.props.installment?.groupId !== groupId)
  ) {
    throw new NotFoundError('Parcelamento');
  }
  const total = Money.sum(lines.map((l) => l.transaction.amount));
  const paid = Money.sum(
    lines.filter((l) => l.status !== 'upcoming').map((l) => l.transaction.amount),
  );
  const installmentTotal = first.transaction.props.installment?.total ?? lines.length;
  const present = new Set(lines.map((l) => l.number));
  const missingNumbers = Array.from({ length: installmentTotal }, (_, i) => i + 1).filter(
    (n) => !present.has(n),
  );
  return {
    groupId,
    reference: first.transaction,
    description: installmentBaseDescription(first.transaction.props.description),
    installmentTotal,
    lines,
    missingNumbers,
    total,
    paid,
    remaining: total.subtract(paid),
  };
}

/** Próxima parcela a vencer (data depois de hoje); `null` se nenhuma. */
export function nextInstallment(purchase: InstallmentPurchase): InstallmentLine | null {
  return purchase.lines.find((l) => l.status === 'upcoming') ?? null;
}

/** Quantas parcelas já passaram (data ≤ hoje). */
export function paidInstallmentCount(purchase: InstallmentPurchase): number {
  return purchase.lines.filter((l) => l.status !== 'upcoming').length;
}

/** Parcelas com data dentro de `[from, to]` (limites opcionais e inclusivos), por número. */
export function installmentsBetween(
  purchase: InstallmentPurchase,
  from: CivilDate | undefined,
  to: CivilDate | undefined,
): InstallmentLine[] {
  if (!from && !to) return [];
  return purchase.lines.filter((l) => {
    const d = l.transaction.props.occurredOn;
    return (!from || d.compare(from) >= 0) && (!to || d.compare(to) <= 0);
  });
}
