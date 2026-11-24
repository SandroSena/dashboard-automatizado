/**
 * Token de convite guardado na aba (sessionStorage) enquanto a pessoa entra na conta: o
 * `?redirect=` do login não carrega o token, que só vive no fragmento do link.
 */
const PENDING_KEY = 'financas:convite';

export function savePendingInvite(token: string): void {
  try {
    sessionStorage.setItem(PENDING_KEY, token);
  } catch {
    // storage indisponível: depois do login, basta abrir o link de novo
  }
}

export function readPendingInvite(): string | undefined {
  try {
    return sessionStorage.getItem(PENDING_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function clearPendingInvite(): void {
  try {
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // nada a limpar
  }
}
