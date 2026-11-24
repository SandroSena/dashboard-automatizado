/** Espaço não separável (U+00A0) que o Intl usa entre "R$" e o número. */
export const NBSP = String.fromCharCode(0xa0);

/** Normaliza NBSP para espaço comum, para comparar textos formatados. */
export const plain = (s: string): string => s.replaceAll(NBSP, ' ');

/** Matcher do Testing Library: texto exato após normalizar NBSP. */
export const textIs =
  (expected: string) =>
  (content: string): boolean =>
    plain(content) === expected;
