import type { CategoryDto, HouseholdSummaryDto, TransactionType } from '@repo/shared';
import { McpUserError, type FinanceBackend } from './ports.js';

/**
 * Resolução de nomes vindos do modelo (categoria, casal, membro) → ids. Só **mapeamento de
 * entrada**: as regras (membro ativo, casal no scope, categoria do contexto) continuam nos
 * casos de uso da API. Ambíguo ou sem correspondência → erro acionável listando as opções,
 * para o modelo perguntar ao usuário.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Minúsculas, sem acentos e espaços extras ("Saúde " → "saude"). */
export function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const SELF_WORDS = new Set(['eu', 'me', 'mim', 'voce', 'self', 'proprio', 'propria']);

export function isSelfReference(value: string): boolean {
  return SELF_WORDS.has(normalize(value));
}

export interface ResolvedHousehold {
  readonly household: HouseholdSummaryDto;
}

/** Casal do usuário por id/nome; sem `ref` → o único casal ativo. */
export function resolveHousehold(
  households: readonly HouseholdSummaryDto[],
  ref: string | undefined,
): HouseholdSummaryDto {
  if (households.length === 0) {
    throw new McpUserError(
      'Você não participa de um casal no Finanças. Lance como pessoal (context "personal") ou crie/aceite um convite de casal pelo app.',
    );
  }
  if (!ref) {
    if (households.length === 1) return households[0] as HouseholdSummaryDto;
    throw new McpUserError(
      `Você participa de mais de um casal: ${households.map((h) => `"${h.name}"`).join(', ')}. Pergunte ao usuário qual e informe "household".`,
    );
  }
  const byId = households.find((h) => h.id === ref);
  if (byId) return byId;
  const wanted = normalize(ref);
  const matches = households.filter((h) => normalize(h.name) === wanted);
  const first = matches[0];
  if (matches.length === 1 && first) return first;
  // Nunca "chutar" o único casal quando o nome não confere: o modelo precisa perguntar.
  throw new McpUserError(
    `Casal "${ref}" não encontrado. Casais disponíveis: ${households.map((h) => `"${h.name}"`).join(', ')}.`,
  );
}

/**
 * Membro **atual** do casal por nome (ou "eu"/id). Aceita o primeiro nome ("Laura" para
 * "Laura Sena"). Ex-membros não podem pagar despesa nova nem fazer acerto.
 */
export function resolveMember(
  household: HouseholdSummaryDto,
  ref: string,
  selfUserId: string,
): { userId: string; displayName: string; isCurrentUser: boolean } {
  const active = household.members.filter((m) => !m.former);
  const pick = (m: (typeof active)[number]) => ({
    userId: m.userId,
    displayName: m.displayName,
    isCurrentUser: m.userId === selfUserId,
  });
  if (isSelfReference(ref)) {
    const self = active.find((m) => m.userId === selfUserId);
    if (self) return pick(self);
  }
  const byId = active.find((m) => m.userId === ref);
  if (byId) return pick(byId);
  const wanted = normalize(ref);
  const exact = active.filter((m) => normalize(m.displayName) === wanted);
  const byFirstName =
    exact.length > 0
      ? exact
      : active.filter((m) => normalize(m.displayName).split(' ')[0] === wanted);
  const only = byFirstName[0];
  if (byFirstName.length === 1 && only) return pick(only);
  const names = active.map((m) => `"${m.displayName}"`).join(', ');
  const former = household.members.find((m) => m.former && normalize(m.displayName) === wanted);
  if (former) {
    throw new McpUserError(
      `"${ref}" é ex-membro do casal e não pode ser escolhido. Membros atuais: ${names}.`,
    );
  }
  throw new McpUserError(
    byFirstName.length > 1
      ? `Mais de um membro corresponde a "${ref}". Pergunte ao usuário: ${names}.`
      : `Membro "${ref}" não encontrado no casal "${household.name}". Membros atuais: ${names}.`,
  );
}

function categoryMatches(c: CategoryDto, wanted: string): 'exact' | 'alias' | 'partial' | null {
  if (c.systemKey && normalize(c.systemKey) === wanted) return 'exact';
  if (normalize(c.name) === wanted) return 'exact';
  if (c.aliases.some((a) => normalize(a) === wanted)) return 'alias';
  const name = normalize(c.name);
  if (wanted.length >= 3 && (name.includes(wanted) || name.split(' ').includes(wanted))) {
    return 'partial';
  }
  return null;
}

export type CategoryMatch =
  | { readonly status: 'found'; readonly category: CategoryDto }
  | { readonly status: 'ambiguous'; readonly candidates: readonly CategoryDto[] }
  | { readonly status: 'none' };

/**
 * Procura `ref` numa lista de categorias por id, `system_key`, nome ou apelido (sem diferenciar
 * maiúsculas e acentos). Preferência: exato > apelido > parte do nome (`allowPartial`).
 */
export function findCategory(
  categories: readonly CategoryDto[],
  ref: string,
  options: { allowPartial?: boolean } = {},
): CategoryMatch {
  if (UUID.test(ref)) {
    const byId = categories.find((c) => c.id === ref);
    if (byId) return { status: 'found', category: byId };
  }
  const wanted = normalize(ref);
  const levels =
    options.allowPartial === false
      ? (['exact', 'alias'] as const)
      : (['exact', 'alias', 'partial'] as const);
  for (const level of levels) {
    const found = categories.filter((c) => categoryMatches(c, wanted) === level);
    const first = found[0];
    if (found.length === 1 && first) return { status: 'found', category: first };
    if (found.length > 1) return { status: 'ambiguous', candidates: found };
  }
  return { status: 'none' };
}

export const isUuid = (value: string): boolean => UUID.test(value);

/**
 * Categoria do contexto por id, `system_key`, nome ou apelido (sem diferenciar maiúsculas e
 * acentos). Preferência: exato > apelido > parte do nome; arquivadas ficam de fora.
 */
export async function resolveCategory(
  backend: FinanceBackend,
  input: {
    ref: string;
    context: 'personal' | 'household';
    householdId?: string;
    kind?: TransactionType;
  },
): Promise<CategoryDto> {
  const all = await backend.listCategories({
    context: input.context,
    ...(input.householdId ? { householdId: input.householdId } : {}),
    ...(input.kind ? { kind: input.kind } : {}),
  });
  const categories = all.filter((c) => !c.archived);
  const match = findCategory(categories, input.ref);
  if (match.status === 'found') return match.category;
  if (match.status === 'ambiguous') {
    throw new McpUserError(
      `A categoria "${input.ref}" é ambígua: ${match.candidates.map((c) => `"${c.name}"`).join(', ')}. Pergunte ao usuário qual usar.`,
    );
  }
  const kindLabel = input.kind === 'income' ? 'receita' : input.kind === 'expense' ? 'despesa' : '';
  throw new McpUserError(
    `Categoria "${input.ref}" não encontrada${kindLabel ? ` entre as de ${kindLabel}` : ''} ${
      input.context === 'household' ? 'do casal' : 'pessoais'
    }. Use list_categories ou escolha uma destas: ${categories.map((c) => `"${c.name}"`).join(', ')}.`,
  );
}
