/** Formatação pt-BR das respostas das tools (texto curto para o modelo confirmar ao usuário). */

const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const;

const WEEKDAYS = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
] as const;

/** Centavos → "R$ 1.200,50" (inteiros; nunca float para somar). */
export function formatCents(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100);
  const centavos = String(abs % 100).padStart(2, '0');
  const withDots = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negative ? '−' : ''}R$ ${withDots},${centavos}`;
}

/** `2026-11-23` → `23/11` (ano só quando difere do ano de referência). */
export function formatDay(iso: string, referenceIso?: string): string {
  const [y, m, d] = iso.split('-');
  const sameYear = referenceIso ? referenceIso.slice(0, 4) === y : true;
  return sameYear ? `${d}/${m}` : `${d}/${m}/${y}`;
}

/** `2026-11` → `novembro/2026`. */
export function formatMonth(yearMonth: string): string {
  const [y, m] = yearMonth.split('-');
  return `${MONTHS[Number(m) - 1] ?? m}/${y}`;
}

/** Dia da semana de uma data civil (sem fuso: a data já é de São Paulo). */
export function weekdayOf(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
  return WEEKDAYS[date.getUTCDay()] ?? '';
}

export function formatPercent(ratio: number | null): string {
  if (ratio === null) return '—';
  return `${(ratio * 100).toFixed(0)}%`;
}

/** Soma/subtrai dias de uma data civil ISO. */
export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days));
  return date.toISOString().slice(0, 10);
}

export const PAYMENT_LABELS: Record<string, string> = {
  pix: 'Pix',
  debit: 'débito',
  credit: 'crédito',
  cash: 'dinheiro',
  boleto: 'boleto',
  transfer: 'transferência',
  other: 'outro',
};

/** Rótulos pt-BR dos bancos (os mesmos de `@repo/shared`). */
export { BANK_LABELS } from '@repo/shared';
