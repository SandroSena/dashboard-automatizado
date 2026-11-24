import type { CategoryKind } from './category.js';

export interface DefaultCategory {
  readonly systemKey: string;
  readonly name: string;
  readonly kind: CategoryKind;
  readonly colorIndex: number;
  readonly aliases: readonly string[];
}

const expense = (
  systemKey: string,
  name: string,
  colorIndex: number,
  aliases: readonly string[],
): DefaultCategory => ({ systemKey, name, kind: 'expense', colorIndex, aliases });

const income = (
  systemKey: string,
  name: string,
  colorIndex: number,
  aliases: readonly string[],
): DefaultCategory => ({ systemKey, name, kind: 'income', colorIndex, aliases });

/**
 * Categorias padrão pt-BR (skill `database`, ADR 0012). A `system_key` é estável: renomear
 * não muda a chave. Cores seguem a paleta categórica (1–8) usada nos mocks do design.
 */
export const DEFAULT_CATEGORIES: readonly DefaultCategory[] = [
  expense('housing', 'Moradia', 1, ['aluguel', 'condomínio', 'iptu']),
  expense('groceries', 'Mercado', 2, ['supermercado', 'feira', 'hortifruti']),
  expense('restaurants', 'Restaurantes e delivery', 3, ['restaurante', 'ifood', 'delivery']),
  expense('transport', 'Transporte', 4, ['uber', 'combustível', 'gasolina', 'ônibus', 'metrô']),
  expense('health', 'Saúde', 5, ['farmácia', 'médico', 'consulta', 'plano de saúde']),
  expense('leisure', 'Lazer', 6, ['cinema', 'show', 'passeio']),
  expense('subscriptions', 'Assinaturas', 7, ['streaming', 'netflix', 'spotify', 'academia']),
  expense('other', 'Outros', 8, ['diversos']),
  expense('utilities', 'Contas da casa', 1, ['luz', 'energia', 'água', 'gás', 'internet']),
  expense('education', 'Educação', 2, ['curso', 'escola', 'faculdade', 'livros']),
  expense('shopping', 'Compras', 3, ['roupas', 'eletrônicos']),
  expense('pets', 'Pets', 4, ['pet shop', 'veterinário', 'ração']),
  expense('travel', 'Viagem', 5, ['hotel', 'passagem', 'hospedagem']),
  expense('gifts', 'Presentes', 6, ['presente', 'aniversário']),
  income('salary', 'Salário', 1, ['pagamento', 'holerite']),
  income('freelance', 'Freelance', 2, ['freela', 'projeto']),
  income('investment_income', 'Rendimentos', 3, ['juros', 'dividendos', 'rendimento']),
  income('refund', 'Reembolso', 4, ['estorno', 'devolução']),
  income('other_income', 'Outras receitas', 8, []),
];

/** Categorias padrão de um contexto: pessoal recebe todas; casal só as de despesa. */
export function defaultCategoriesFor(
  context: 'personal' | 'household',
): readonly DefaultCategory[] {
  return context === 'household'
    ? DEFAULT_CATEGORIES.filter((c) => c.kind === 'expense')
    : DEFAULT_CATEGORIES;
}
