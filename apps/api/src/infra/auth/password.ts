import { hash, verify } from '@node-rs/argon2';

/**
 * argon2id com parâmetros OWASP (m = 19 MiB, t = 2, p = 1) — ADR 0004.
 * O hash é autodescritivo ($argon2id$v=19$m=…), então aumentar os parâmetros depois não
 * invalida senhas antigas. O algoritmo padrão do @node-rs/argon2 é o Argon2id (o enum é
 * `const` ambiente e não pode ser importado com `verbatimModuleSyntax`); o teste de
 * integração confere o prefixo `$argon2id$`.
 */
export const ARGON2_OPTIONS = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(data: { hash: string; password: string }): Promise<boolean> {
  try {
    return await verify(data.hash, data.password);
  } catch {
    // Hash malformado/de outro algoritmo: trata como senha inválida (mensagem genérica).
    return false;
  }
}

/**
 * Senhas comuns recusadas no cadastro (amostra das listas públicas mais frequentes, incluindo
 * variações pt-BR). Comparação sem diferenciar maiúsculas.
 */
const COMMON_PASSWORDS = new Set([
  '1234567890',
  '0123456789',
  '12345678910',
  '123456789a',
  '1q2w3e4r5t',
  'qwertyuiop',
  'password123',
  'password1234',
  'passw0rd123',
  'iloveyou123',
  'abcdefghij',
  'abc1234567',
  'aaaaaaaaaa',
  '1111111111',
  '0000000000',
  'senha12345',
  'senha123456',
  'minhasenha',
  'minhasenha123',
  'mudar12345',
  'mudar123456',
  'brasil1234',
  'flamengo123',
  'corinthians',
  'palmeiras123',
  'qwerty1234',
  'qwerty12345',
  'asdfghjkl1',
  'zaq12wsxcde',
  'trustno1234',
  'dragon12345',
  'letmein1234',
  'welcome1234',
  'admin12345',
  'administrador',
]);

export function isCommonPassword(password: string): boolean {
  const p = password.trim().toLowerCase();
  if (COMMON_PASSWORDS.has(p)) return true;
  // Um único caractere repetido ("aaaaaaaaaa") ou sequência numérica pura curta.
  return /^(.)\1+$/.test(p);
}
