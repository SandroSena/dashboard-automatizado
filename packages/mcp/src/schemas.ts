import {
  aliasesSchema,
  bankFilterSchema,
  bankSchema,
  categoryNameSchema,
  descriptionSchema,
  isoDateSchema,
  paymentMethodSchema,
  positiveCentsSchema,
  transactionTypeSchema,
  yearMonthSchema,
} from '@repo/shared';
import { z } from 'zod';

/**
 * Schemas de entrada das tools (snake_case, o que o modelo preenche). Primitivos de
 * `@repo/shared` (centavos inteiros, data ISO, AAAA-MM, forma de pagamento); regras que
 * dependem de dados (membro ativo, categoria do contexto) ficam nos casos de uso.
 * Sem `transform`/`refine` aqui: viram JSON Schema puro para o modelo.
 */

/** Teto de sanidade: R$ 10 milhões por lançamento (evita "3 mil" virar 3000000000). */
const MAX_CENTS = 1_000_000_000;

const amountCents = positiveCentsSchema
  .max(MAX_CENTS)
  .describe(
    'Valor em CENTAVOS inteiros (sempre positivo; o tipo define o sinal). "R$ 45" → 4500; "R$ 1.200,50" → 120050; "1,5k" → 150000; "3 mil" → 300000; "50 conto" → 5000.',
  );

const contextSchema = z
  .enum(['personal', 'household'])
  .describe(
    '"personal" (padrão) ou "household" (conta do casal). Só use "household" se o usuário mencionar casal/nosso/da casa/conta conjunta/dividido.',
  );

const householdRef = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .describe('Nome ou id do casal. Omita se o usuário participa de um único casal.');

const categoryRef = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .describe(
    'Categoria por nome, apelido ou system_key (ex.: "Restaurantes e delivery", "ifood", "restaurants"). Na dúvida, chame list_categories.',
  );

const memberRef = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .describe('Nome do membro do casal (ex.: "Laura") ou "eu" para quem está falando.');

const bankRef = bankSchema.describe(
  'Banco (só lançamento PESSOAL): "nubank", "itau", "bradesco" ou "other" (qualquer outro banco). "no Nubank" → nubank; "no Itaú"/"no Itau" → itau; "no Bradesco" → bradesco; outro banco citado (Inter, Santander, C6, Caixa…) → other. O casal não tem banco.',
);

export const addTransactionInput = z.object({
  type: transactionTypeSchema.describe('"expense" (gasto) ou "income" (receita).'),
  amount_cents: amountCents,
  category: categoryRef,
  occurred_on: isoDateSchema
    .optional()
    .describe('Data AAAA-MM-DD no fuso America/Sao_Paulo. Omitido = hoje.'),
  description: descriptionSchema.describe(
    'Descrição curta do lançamento, como o usuário disse (ex.: "iFood", "Uber", "Aluguel").',
  ),
  payment_method: paymentMethodSchema
    .optional()
    .describe(
      'pix, debit, credit, cash, boleto, transfer ou other. "no cartão"/"em 10x" → credit.',
    ),
  bank: bankRef
    .optional()
    .describe(
      'OBRIGATÓRIO no pessoal; PROIBIDO no casal (omita com context "household"). "nubank", "itau", "bradesco" ou "other": "no Nubank" → nubank; "no Itaú"/"no Itau" → itau; "no Bradesco" → bradesco; outro banco citado → other. Pessoal sem banco dito pelo usuário → PERGUNTE antes de lançar (não chute). Parcelado: todas as parcelas recebem o mesmo banco.',
    ),
  context: contextSchema.default('personal'),
  household: householdRef.optional(),
  paid_by: memberRef
    .optional()
    .describe(
      'Só no casal: quem pagou (nome do membro ou "eu"). Omitido = quem está falando. Proibido no pessoal.',
    ),
  installments: z
    .number()
    .int()
    .min(2)
    .max(120)
    .optional()
    .describe(
      'Parcelas ("em 10x" → 10). amount_cents é o valor TOTAL; o sistema divide e lança uma parcela por mês.',
    ),
});
export type AddTransactionInput = z.infer<typeof addTransactionInput>;

export const listTransactionsInput = z.object({
  context: z
    .enum(['all', 'personal', 'household'])
    .default('all')
    .describe('"all" (padrão) = pessoais + casal.'),
  household: householdRef.optional(),
  month: yearMonthSchema.optional().describe('Mês AAAA-MM (atalho para from/to).'),
  from: isoDateSchema.optional().describe('Data inicial AAAA-MM-DD (inclusiva).'),
  to: isoDateSchema.optional().describe('Data final AAAA-MM-DD (inclusiva).'),
  category: categoryRef.optional(),
  type: transactionTypeSchema.optional(),
  bank: bankFilterSchema
    .optional()
    .describe(
      'Filtra pelo banco (só pessoais têm banco): "nubank", "itau", "bradesco", "other" ou "none" (só pessoais antigos, sem banco). Com bank, lançamentos do casal nunca aparecem.',
    ),
  search: z.string().trim().min(1).max(100).optional().describe('Texto na descrição.'),
  installments_only: z
    .boolean()
    .optional()
    .describe(
      'true = só parcelas de compras parceladas (inclusive as futuras). Com month: as parcelas daquele mês ("quais parcelas tenho em dezembro?").',
    ),
  limit: z.number().int().min(1).max(50).default(20),
  cursor: z
    .string()
    .max(200)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional()
    .describe('next_cursor da resposta anterior, para a próxima página.'),
});
export type ListTransactionsInput = z.infer<typeof listTransactionsInput>;

export const updateTransactionInput = z.object({
  id: z.uuid().describe('Id do lançamento (de list_transactions/search_transactions).'),
  type: transactionTypeSchema.optional(),
  amount_cents: amountCents.optional(),
  category: categoryRef.optional(),
  occurred_on: isoDateSchema.optional(),
  description: descriptionSchema.optional(),
  payment_method: paymentMethodSchema.nullable().optional().describe('null remove a forma.'),
  bank: bankRef
    .optional()
    .describe(
      'Troca o banco ("nubank", "itau", "bradesco" ou "other") — só de lançamento pessoal (o casal não tem banco). Não dá para remover o banco.',
    ),
  paid_by: memberRef.optional().describe('Só no casal: quem pagou.'),
  scope: z
    .enum(['this', 'following', 'all'])
    .default('this')
    .describe(
      'Só para parcelado: "this" (padrão) = só esta parcela; "following" = esta e as próximas; "all" = todas as parcelas da compra ("muda o banco de todas as parcelas da TV" → all; "da 3ª em diante" → following no id da 3ª). Em lote só mudam category, description, payment_method, bank e paid_by; amount_cents, occurred_on e type só parcela a parcela (scope "this"). Se o usuário não disser se é só esta ou todas, pergunte.',
    ),
});
export type UpdateTransactionInput = z.infer<typeof updateTransactionInput>;

export const deleteTransactionInput = z.object({
  id: z.uuid().describe('Id do lançamento.'),
  scope: z
    .enum(['this', 'following'])
    .default('this')
    .describe('Parcelado: "this" = só esta parcela; "following" = esta e as próximas.'),
});
export type DeleteTransactionInput = z.infer<typeof deleteTransactionInput>;

export const getSummaryInput = z.object({
  month: yearMonthSchema
    .optional()
    .describe(
      'Mês AAAA-MM. Omitido = mês atual (até hoje). Mês futuro = só o que já está lançado (parcelas).',
    ),
  context: contextSchema.default('personal'),
  household: householdRef.optional(),
});
export type GetSummaryInput = z.infer<typeof getSummaryInput>;

export const listCategoriesInput = z.object({
  context: contextSchema.default('personal'),
  household: householdRef.optional(),
  kind: transactionTypeSchema.optional().describe('Filtra por "expense" ou "income".'),
});
export type ListCategoriesInput = z.infer<typeof listCategoriesInput>;

export const setBudgetInput = z.object({
  category: categoryRef.describe('Categoria de DESPESA (nome, apelido ou system_key).'),
  amount_cents: amountCents.describe('Orçamento do mês em centavos inteiros.'),
  month: yearMonthSchema.optional().describe('Mês AAAA-MM. Omitido = mês atual.'),
  context: contextSchema.default('personal'),
  household: householdRef.optional(),
});
export type SetBudgetInput = z.infer<typeof setBudgetInput>;

export const householdOnlyInput = z.object({ household: householdRef.optional() });
export type HouseholdOnlyInput = z.infer<typeof householdOnlyInput>;

export const registerSettlementInput = z.object({
  household: householdRef.optional(),
  from: memberRef.describe('Quem pagou o acerto (transferiu o dinheiro): nome ou "eu".'),
  to: memberRef.describe('Quem recebeu o acerto: nome ou "eu".'),
  amount_cents: amountCents,
  settled_on: isoDateSchema.optional().describe('Data AAAA-MM-DD. Omitido = hoje.'),
  note: z.string().trim().max(200).optional(),
});
export type RegisterSettlementInput = z.infer<typeof registerSettlementInput>;

export const searchTransactionsInput = z.object({
  query: z.string().trim().min(2).max(100).describe('Texto a procurar na descrição (≥ 2 letras).'),
  limit: z.number().int().min(1).max(20).default(5).describe('Máximo por grupo (pessoal/casal).'),
});
export type SearchTransactionsInput = z.infer<typeof searchTransactionsInput>;

export const getInstallmentPurchaseInput = z.object({
  id: z
    .uuid()
    .optional()
    .describe('Id de qualquer parcela da compra (de list_transactions/search_transactions).'),
  group_id: z.uuid().optional().describe('installment.groupId da compra, se já souber.'),
  search: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .optional()
    .describe('Texto da descrição da compra ("geladeira", "TV"), quando não houver id.'),
});
export type GetInstallmentPurchaseInput = z.infer<typeof getInstallmentPurchaseInput>;

const categoryAliases = aliasesSchema.describe(
  'Apelidos (outras palavras que o usuário usa para a categoria), ex.: "cachorro e ração" → ["cachorro", "ração"]. Usados para achar a categoria ao lançar.',
);

const ownCategoryRef = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .describe(
    'Categoria PESSOAL do usuário: id, nome exato ou apelido (ex.: "Card Games"). Na dúvida, chame list_categories.',
  );

const categoryKindFilter = transactionTypeSchema
  .optional()
  .describe('Só para desempatar quando houver categoria de despesa e de receita com o mesmo nome.');

export const createCategoryInput = z.object({
  name: categoryNameSchema.describe(
    'Nome da nova categoria, como o usuário disse (ex.: "Card Games"; até 40 caracteres).',
  ),
  kind: transactionTypeSchema
    .default('expense')
    .describe(
      '"expense" (padrão, categoria de gastos) ou "income" (categoria de receitas: "categoria de receita", "de entrada").',
    ),
  aliases: categoryAliases.optional(),
});
export type CreateCategoryInput = z.infer<typeof createCategoryInput>;

export const renameCategoryInput = z.object({
  category: ownCategoryRef,
  new_name: categoryNameSchema
    .optional()
    .describe('Novo nome (até 40 caracteres). Omita se for só trocar os apelidos.'),
  aliases: categoryAliases
    .optional()
    .describe(
      'Lista COMPLETA de apelidos (substitui a atual; [] remove todos). Para acrescentar, inclua os apelidos atuais (veja list_categories). Omita para manter.',
    ),
  kind: categoryKindFilter,
});
export type RenameCategoryInput = z.infer<typeof renameCategoryInput>;

export const deleteCategoryInput = z.object({
  category: ownCategoryRef,
  kind: categoryKindFilter,
});
export type DeleteCategoryInput = z.infer<typeof deleteCategoryInput>;

// ─── recorrentes (ADR 0027): despesa fixa (pessoal/casal) ou receita fixa (só pessoal) ─────

const recurringId = z.uuid().describe('Id do recorrente (de list_recurring).');

const dayOfMonth = z
  .number()
  .int()
  .min(1)
  .max(31)
  .describe(
    'Dia do mês da cobrança (1–31): "todo dia 10" → 10. Mês sem esse dia (ex.: 31 em fevereiro) → lança no último dia do mês.',
  );

export const addRecurringInput = z.object({
  type: transactionTypeSchema
    .default('expense')
    .describe(
      '"expense" (padrão: despesa fixa — aluguel, Netflix) ou "income" (receita fixa, ex.: salário fixo). "income" só no PESSOAL: o casal só tem despesas.',
    ),
  description: descriptionSchema.describe(
    'Descrição curta, como o usuário disse (ex.: "Netflix", "Aluguel", "Academia", "Salário").',
  ),
  amount_cents: amountCents.describe(
    'Valor FIXO de cada mês em CENTAVOS inteiros ("55,90" → 5590). Só para valor que é sempre o mesmo.',
  ),
  category: categoryRef.describe(
    'Categoria do MESMO tipo, por nome, apelido ou system_key. Despesa: Netflix/Spotify → subscriptions; aluguel/condomínio → housing; academia → subscriptions. Receita: salário → salary.',
  ),
  day_of_month: dayOfMonth,
  starts_on: isoDateSchema
    .optional()
    .describe(
      'Data de início AAAA-MM-DD. Omitido = hoje. Início no passado NÃO lança meses passados: o primeiro lançamento é a primeira data de cobrança a partir de hoje.',
    ),
  payment_method: paymentMethodSchema
    .optional()
    .describe('pix, debit, credit, cash, boleto, transfer ou other. "no cartão" → credit.'),
  bank: bankRef
    .optional()
    .describe(
      'OBRIGATÓRIO no pessoal; PROIBIDO no casal (omita com context "household"). Pessoal sem banco dito → PERGUNTE antes (não chute).',
    ),
  context: contextSchema.default('personal'),
  household: householdRef.optional(),
});
export type AddRecurringInput = z.infer<typeof addRecurringInput>;

export const listRecurringInput = z.object({
  context: z
    .enum(['all', 'personal', 'household'])
    .default('all')
    .describe('"all" (padrão) = pessoais + casal.'),
  household: householdRef.optional(),
  status: z
    .enum(['active', 'canceled', 'all'])
    .default('active')
    .describe('"active" (padrão), "canceled" ou "all".'),
});
export type ListRecurringInput = z.infer<typeof listRecurringInput>;

/** Sem `type`: o tipo (despesa/receita) de um recorrente nunca muda depois de criado. */
export const updateRecurringInput = z.object({
  id: recurringId,
  description: descriptionSchema.optional(),
  amount_cents: amountCents.optional().describe('Novo valor fixo mensal em centavos.'),
  category: categoryRef
    .optional()
    .describe('Nova categoria, do mesmo tipo do recorrente (despesa ou receita).'),
  day_of_month: dayOfMonth.optional(),
  starts_on: isoDateSchema
    .optional()
    .describe('Novo início AAAA-MM-DD (só antes do primeiro lançamento gerado).'),
  payment_method: paymentMethodSchema.nullable().optional().describe('null remove a forma.'),
  bank: bankRef
    .optional()
    .describe('Troca o banco (só recorrente pessoal; o casal não tem banco).'),
});
export type UpdateRecurringInput = z.infer<typeof updateRecurringInput>;

export const cancelRecurringInput = z.object({ id: recurringId });
export type CancelRecurringInput = z.infer<typeof cancelRecurringInput>;

// ─── ponto de partida do status financeiro (ADR 0028) ─────────────────────────────────────

/** Teto do |valor|: R$ 100 milhões (o mesmo da API). */
const STARTING_MAX_CENTS = 10_000_000_000;

export const setStartingBalanceInput = z.object({
  date: isoDateSchema.describe(
    'Dia AAAA-MM-DD (hoje ou antes; nunca futuro). O valor vale para o FIM desse dia: lançamentos com data até ele deixam de contar no saldo acumulado. "Em 31/10 eu tinha 2 mil" → "AAAA-10-31". "No começo de novembro eu tinha 2 mil" → o dia anterior ao começo (último dia de outubro).',
  ),
  amount_cents: z
    .number()
    .int()
    .min(0)
    .max(STARTING_MAX_CENTS)
    .describe(
      'Valor SEM sinal, em centavos inteiros ("2 mil" → 200000; "500" → 50000; zero vale).',
    ),
  situation: z
    .enum(['had_money', 'owed'])
    .describe(
      '"had_money" = tinha esse dinheiro (saldo positivo: "tinha 2 mil na conta", "sobrava"); "owed" = estava devendo esse valor (saldo negativo: "estava devendo 500", "no vermelho", "no cheque especial"). Na dúvida, PERGUNTE.',
    ),
});
export type SetStartingBalanceInput = z.infer<typeof setStartingBalanceInput>;

/** Schemas por nome de tool (corpus de frases e testes). */
export const TOOL_INPUT_SCHEMAS = {
  add_transaction: addTransactionInput,
  list_transactions: listTransactionsInput,
  update_transaction: updateTransactionInput,
  delete_transaction: deleteTransactionInput,
  get_summary: getSummaryInput,
  list_categories: listCategoriesInput,
  set_budget: setBudgetInput,
  list_households: z.object({}),
  get_household_balance: householdOnlyInput,
  register_settlement: registerSettlementInput,
  search_transactions: searchTransactionsInput,
  get_installment_purchase: getInstallmentPurchaseInput,
  create_category: createCategoryInput,
  rename_category: renameCategoryInput,
  delete_category: deleteCategoryInput,
  add_recurring: addRecurringInput,
  list_recurring: listRecurringInput,
  update_recurring: updateRecurringInput,
  cancel_recurring: cancelRecurringInput,
  get_balance_status: z.object({}),
  get_starting_balance: z.object({}),
  set_starting_balance: setStartingBalanceInput,
  clear_starting_balance: z.object({}),
} as const;
export type ToolName = keyof typeof TOOL_INPUT_SCHEMAS;
