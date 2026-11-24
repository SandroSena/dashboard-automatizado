/**
 * Recorte e escala de séries mensais **só para exibição** (design-system §16): meses antes do
 * primeiro lançamento (ou da criação do casal) não existem — não são "zero".
 */

/** Remove os meses do início até o primeiro com dado (e anteriores a `notBefore`, `YYYY-MM`). */
export function trimLeadingMonths<T extends { month: string }>(
  months: readonly T[],
  hasData: (m: T) => boolean,
  notBefore?: string,
): T[] {
  const first = months.findIndex((m) => hasData(m) && (!notBefore || m.month >= notBefore));
  return first < 0 ? [] : months.slice(first);
}

/** Mínimo de meses para desenhar uma evolução (com 1 mês, mostra o estado "a partir do 2º"). */
export const MIN_MONTHS_FOR_SERIES = 2;

const STEPS = [1, 2, 2.5, 5, 10];

/**
 * Ticks "redondos" para eixo em centavos (R$ 5 mil, R$ 10 mil…): de 0 (ou −max) até cobrir `max`
 * com no máximo `count` intervalos.
 */
export function niceTicks(max: number, options: { count?: number; symmetric?: boolean } = {}) {
  const { count = 3, symmetric = false } = options;
  const top = Math.max(Math.abs(max), 1);
  const raw = top / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = (STEPS.find((s) => s * magnitude >= raw) ?? 10) * magnitude;
  const n = Math.ceil(top / step);
  const positive = Array.from({ length: n + 1 }, (_, i) => i * step);
  if (!symmetric) return { ticks: positive, domain: [0, n * step] as [number, number] };
  const ticks = [
    ...positive
      .slice(1)
      .reverse()
      .map((v) => -v),
    ...positive,
  ];
  return { ticks, domain: [-n * step, n * step] as [number, number] };
}
