/**
 * Valor digitado em pt-BR → centavos inteiros, sem `parseFloat` (react-patterns: "nunca
 * `parseFloat` direto"). Aceita "1.234,56", "1234,5", "45", "R$ 45,90" e, por tolerância,
 * "45.90" (ponto seguido de 1–2 dígitos no fim = decimal). Devolve `null` quando não é um valor.
 */
export function parseMoneyInput(raw: string): number | null {
  const text = raw.replace(/R\$/gi, '').replace(/\s/g, '').trim();
  if (text === '') return null;
  if (!/^[\d.,]+$/.test(text)) return null;

  let integerPart: string;
  let fraction: string;
  const lastComma = text.lastIndexOf(',');
  if (lastComma >= 0) {
    integerPart = text.slice(0, lastComma);
    fraction = text.slice(lastComma + 1);
    if (integerPart.includes(',')) return null;
    if (!isGroupedOrPlain(integerPart)) return null;
    integerPart = integerPart.replaceAll('.', '');
  } else {
    const lastDot = text.lastIndexOf('.');
    const tail = lastDot >= 0 ? text.slice(lastDot + 1) : '';
    const dots = text.split('.').length - 1;
    if (dots === 1 && tail.length >= 1 && tail.length <= 2) {
      // "45.90" — ponto decimal (teclado sem vírgula).
      integerPart = text.slice(0, lastDot);
      fraction = tail;
    } else {
      if (!isGroupedOrPlain(text)) return null;
      integerPart = text.replaceAll('.', '');
      fraction = '';
    }
  }

  if (fraction.length > 2 || !/^\d*$/.test(fraction)) return null;
  if (integerPart === '' && fraction === '') return null;
  if (!/^\d*$/.test(integerPart)) return null;

  const reais = integerPart === '' ? 0n : BigInt(integerPart);
  const cents = reais * 100n + BigInt(fraction.padEnd(2, '0') || '0');
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(cents);
}

/** "1234" ou "1.234.567" (grupos de 3 depois do primeiro). */
function isGroupedOrPlain(s: string): boolean {
  if (!s.includes('.')) return /^\d*$/.test(s);
  return /^\d{1,3}(\.\d{3})+$/.test(s);
}

const groupFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

/** Centavos → texto para preencher o campo ("1.234,56"), sem "R$" e sem passar por float. */
export function formatMoneyInput(cents: number): string {
  if (!Number.isSafeInteger(cents)) throw new RangeError('Centavos devem ser inteiros');
  const negative = cents < 0;
  const abs = BigInt(Math.abs(cents));
  const body = `${groupFormat.format(abs / 100n)},${(abs % 100n).toString().padStart(2, '0')}`;
  return negative ? `-${body}` : body;
}
