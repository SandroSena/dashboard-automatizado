import type { CategoryKind } from './category.js';

export interface DefaultCategory {
  readonly systemKey: string;
  readonly name: string;
  readonly kind: CategoryKind;
  /** Índice da paleta (1–16) ou `null` = "Sem cor" (neutra). Padrão nunca tem cor livre. */
  readonly colorIndex: number | null;
  readonly aliases: readonly string[];
}

const expense = (
  systemKey: string,
  name: string,
  colorIndex: number | null,
  aliases: readonly string[],
): DefaultCategory => ({ systemKey, name, kind: 'expense', colorIndex, aliases });

const income = (
  systemKey: string,
  name: string,
  colorIndex: number | null,
  aliases: readonly string[],
): DefaultCategory => ({ systemKey, name, kind: 'income', colorIndex, aliases });

/**
 * Categorias padrão pt-BR (skill `database`, ADR 0012). A `system_key` é estável: renomear
 * não muda a chave.
 *
 * Cores (Fase 5, opção C de "Cores das categorias" — paleta de 16 + "Personalizada"): as 8
 * despesas principais usam 1..8 e Pets/Compras/Viagem/Educação/Presentes ganham 10, 11, 12, 14
 * e 16. "Outros" e "Outras receitas" continuam **neutras** (`null`). Receitas mantêm 1..4.
 * Histórico: a 0009 aplicou a opção 3 (só 8 cores; ver `LEGACY_DEFAULT_COLORS`) e a 0010
 * preenche os novos índices nas categorias existentes só onde a cor ainda é `null`
 * (`OPTION_C_BACKFILL_COLORS`).
 */
export const DEFAULT_CATEGORIES: readonly DefaultCategory[] = [
  expense('housing', 'Moradia', 1, ['aluguel', 'condomínio', 'iptu']),
  expense('groceries', 'Mercado', 2, ['supermercado', 'feira', 'hortifruti']),
  expense('restaurants', 'Restaurantes e delivery', 3, ['restaurante', 'ifood', 'delivery']),
  expense('transport', 'Transporte', 4, ['uber', 'combustível', 'gasolina', 'ônibus', 'metrô']),
  expense('health', 'Saúde', 5, ['farmácia', 'médico', 'consulta', 'plano de saúde']),
  expense('leisure', 'Lazer', 6, ['cinema', 'show', 'passeio']),
  expense('subscriptions', 'Assinaturas', 7, ['streaming', 'netflix', 'spotify', 'academia']),
  expense('other', 'Outros', null, ['diversos']),
  expense('utilities', 'Contas da casa', 8, ['luz', 'energia', 'água', 'gás', 'internet']),
  expense('education', 'Educação', 14, ['curso', 'escola', 'faculdade', 'livros']),
  expense('shopping', 'Compras', 11, ['roupas', 'eletrônicos']),
  expense('pets', 'Pets', 10, ['pet shop', 'veterinário', 'ração']),
  expense('travel', 'Viagem', 12, ['hotel', 'passagem', 'hospedagem']),
  expense('gifts', 'Presentes', 16, ['presente', 'aniversário']),
  income('salary', 'Salário', 1, ['pagamento', 'holerite']),
  income('freelance', 'Freelance', 2, ['freela', 'projeto']),
  income('investment_income', 'Rendimentos', 3, ['juros', 'dividendos', 'rendimento']),
  income('refund', 'Reembolso', 4, ['estorno', 'devolução']),
  income('other_income', 'Outras receitas', null, []),
];

/**
 * Despesas padrão que a migração 0010 colore (só onde `color_index` ainda é `null`). Mesmo mapa
 * de `DEFAULT_CATEGORIES` para essas chaves; o _down_ da 0010 as devolve a `null`.
 */
export const OPTION_C_BACKFILL_COLORS: Readonly<Record<string, number>> = {
  pets: 10,
  shopping: 11,
  travel: 12,
  education: 14,
  gifts: 16,
};

/**
 * Cores das categorias padrão **antes** da Fase 5 (migração 0000–0008) que a 0009 altera:
 * todas as despesas e "Outras receitas" (`other_income`, receita). Só para documentar/testar a
 * migração 0009, que troca a cor apenas onde ela ainda é esta original.
 */
export const LEGACY_DEFAULT_COLORS: Readonly<Record<string, number>> = {
  housing: 1,
  groceries: 2,
  restaurants: 3,
  transport: 4,
  health: 5,
  leisure: 6,
  subscriptions: 7,
  other: 8,
  utilities: 1,
  education: 2,
  shopping: 3,
  pets: 4,
  travel: 5,
  gifts: 6,
  other_income: 8,
};

/** Categorias padrão de um contexto: pessoal recebe todas; casal só as de despesa. */
export function defaultCategoriesFor(
  context: 'personal' | 'household',
): readonly DefaultCategory[] {
  return context === 'household'
    ? DEFAULT_CATEGORIES.filter((c) => c.kind === 'expense')
    : DEFAULT_CATEGORIES;
}
