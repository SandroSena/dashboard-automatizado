---
name: dominio-financeiro
description: Regras de negócio financeiras do projeto — tipos de transação, categorias, banco (só pessoal), orçamento, parcelamento, recorrentes (despesa fixa; receita fixa só pessoal), regras do casal (50/50, quem pagou, acerto acumulado, privacidade) e interpretação de frases em pt-BR ("ontem", "50 conto", "R$ 1.200,50", "no casal"). Use ao implementar regras de domínio, casos de uso, tools MCP ou testes com frases reais.
---

# Domínio financeiro

## Transação

- `type`: `expense` | `income`. `amount_cents > 0` (o tipo dá o sinal).
- Contexto: **pessoal** (`owner_id`) ou **casal** (`household_id`) — exatamente um.
- Campos: valor, tipo, categoria, data (`occurred_on`), descrição, forma de pagamento
  (`pix`, `debit`, `credit`, `cash`, `boleto`, `transfer`, `other`), `created_by`.
- **Banco** (`bank`, migração 0012, decidido em 2026-11-28): `bradesco` | `itau` | `nubank` |
  `other` (Bradesco, Itaú, Nubank, Outros — lista fixa). Existe **só no pessoal**: obrigatório em
  lançamento pessoal novo (despesa e receita) e ao editar; o casal **nunca** tem banco (CHECK
  `household_id is null or bank is null`; create → 400, PATCH → 422) — o usuário decidiu que o
  banco não muda nada no espaço do casal. Lançamentos pessoais anteriores à regra ficam `null`
  ("Sem banco", sem backfill) e só deixam de ser nulos quando o dono edita. Parcelado: todas as
  parcelas com o mesmo banco. Filtro `bank=none` = só **pessoais** sem banco; "Gastos por banco"
  (`dashboard/spending-by-bank`) conta só despesas pessoais, nunca a metade do casal, nem no
  consolidado.
- **Parcelamento** ("em 10x"): gera N transações mensais vinculadas por `installment_group_id`,
  `installment_number`/`installment_total`, mesmo dia (ou último dia do mês). Valor dividido em
  centavos; resto vai para a 1ª parcela. Sem gestão de fatura no v1.
- **Editar parcelado** (`PATCH` / `update_transaction` com `scope` `this` | `following` | `all`):
  em lote só categoria, descrição, forma de pagamento, banco (pessoal) e quem pagou (casal);
  valor, data e tipo só parcela a parcela (422), porque mudá-los em lote desmontaria a soma e o
  calendário da compra. Tudo numa transação; não parcelado ignora o `scope`.

- **Recorrente** (ADR 0027 e revisão 2026-12-01, `recurring_expenses`): **só valor fixo** todo
  mês — despesa (aluguel, Netflix; pessoal ou do casal) ou **receita só pessoal** (salário fixo).
  Contas e salários variáveis (luz, água, gás, salário PJ/com extras) ficam de fora — um valor fixo
  errado viraria lançamento errado todo mês sem ninguém notar. Receita no casal é recusada (o casal
  só tem despesas; CHECK no banco) e a categoria tem de ser do mesmo tipo. `type` é imutável.
  Campos como os do lançamento (banco só no pessoal) + `dayOfMonth` (mês curto → último dia) e
  `startsOn`. No casal, `paid_by` dos gerados = sempre quem criou; qualquer membro ativo
  edita/cancela.
  - Cursor `next_charge_on` = próxima cobrança não gerada; gerar trava a linha e avança o cursor.
    Por isso apagar ou mudar a data de um gerado **nunca** o faz voltar; UNIQUE(`recurring_id`,
    `recurring_month`) é a segunda barreira contra duplicar.
  - **Sem retroativo**: 1ª cobrança = primeira data ≥ max(início, dia da criação); se for hoje,
    sai na criação. Catch-up: a rotina diária gera tudo que venceu desde o cursor.
  - Mudança vale a partir da próxima cobrança não gerada (inclusive a deste mês); gerados nunca
    mudam. Cancelar é definitivo (sem reativar); sair do casal cancela os do casal.
  - Gerados são lançamentos comuns com `recurringId` (editáveis um a um). Categoria em uso por
    recorrente não se exclui (409 `category_has_recurring`); arquivada, ele continua gerando.

## Casal

- Só despesas; sempre 50/50; `paid_by_user_id` obrigatório (qualquer membro; quem lança pode
  registrar que o outro pagou).
- Parte de cada um: `floor(total/2)` para o não pagador; o pagador arca com o centavo ímpar.
- Saldo **acumulado**: para cada membro, `pago − devido`, menos acertos. Mensagem:
  "Fulana deve R$ X para você" / "Vocês estão quites".
- Acerto (`settlement`) não é gasto: fora de totais, gráficos e "gastos por pessoa".
- "Gastos por pessoa" = soma por `paid_by_user_id` **só** de transações do casal.
- **Privacidade**: dados pessoais nunca entram em nada do casal. Consolidado pessoal (só para o
  dono) = pessoais + 50% do casal (agrupado por `system_key` da categoria).

## Métricas

- Saldo do mês = receitas − despesas (pessoal). Taxa de poupança = saldo / receitas (receitas = 0
  → indefinida, exibir "—").
- Comparação com mês anterior: mesmo intervalo de dias quando o mês está em andamento.
- Orçamento: por categoria e mês (`budget_cents`); realizado = despesas da categoria no mês;
  alertas em 80% e 100%.
- **Status financeiro** (ADR 0028, revisão 2026-11-29): saldo **transportado** só pessoal
  (veio + receitas − despesas = fim, que vira o veio do mês seguinte), do início até o **próximo
  mês** — nunca mais longe (depois dele não há previsão). Corrente = real + previsto (lançados com
  data futura + recorrentes não gerados, despesas e receitas); próximo = todo previsto (veio = fim do corrente +
  lançados com data nele ± recorrentes daquele mês). **Resultado do mês** = receitas (inclusive
  receita recorrente prevista) − gastos lançados − recorrentes de despesa, sem o saldo anterior:
  neutro quanto ao dia em que a pessoa recebe (sem ciclo de pagamento, sem fatura). O "Previsto do
  mês" do painel é só de despesas: receita recorrente não entra nele. Hoje, série e mais baixo: só o corrente.

## Interpretação de frases (pt-BR) — usada pelo Claude via MCP

| Frase                                       | Interpretação                                                                           |
| ------------------------------------------- | --------------------------------------------------------------------------------------- |
| "gastei 45 no iFood ontem"                  | expense 4500, Restaurantes e delivery, data = hoje−1 (São Paulo), desc "iFood", pessoal |
| "recebi 3.200 de salário"                   | income 320000, Salário, hoje                                                            |
| "50 conto de uber"                          | expense 5000, Transporte                                                                |
| "R$ 1.200,50"                               | 120050 centavos (ponto = milhar, vírgula = decimal)                                     |
| "1,5k" / "2 mil" / "mil e duzentos"         | 150000 / 200000 / 120000                                                                |
| "anteontem", "sexta passada", "dia 5"       | datas relativas; "dia 5" no futuro → mês anterior                                       |
| "gastei 200 no mercado, conta do casal"     | casal, paid_by = quem fala                                                              |
| "a Ana pagou 120 da luz do casal"           | casal, paid_by = Ana (membro)                                                           |
| "comprei uma TV de 3 mil em 10x no cartão"  | 10 parcelas de 30000, forma `credit`                                                    |
| "gastei 45 no iFood no Nubank"              | pessoal, `bank` nubank ("no Itaú/Itau" → itau, "no Bradesco" → bradesco)                |
| "paguei 30 de uber no Inter"                | pessoal, `bank` other (qualquer banco fora da lista)                                    |
| "paguei 150 da farmácia do casal no Nubank" | casal, **sem** `bank` (o banco citado é ignorado)                                       |
| "Netflix de 55,90 todo dia 15 no Nubank"    | recorrente pessoal 5590, dia 15, nubank                                                 |
| "salário de 5 mil todo dia 5 no Itaú"       | receita recorrente pessoal 500000, dia 5, itau — antes, confirmar que o valor é fixo    |
| "luz todo dia 10" / salário que varia       | **não** é recorrente (variável): explicar e oferecer lançar o do mês                    |
| "salário da casa todo mês, no casal"        | **não**: receita recorrente só no pessoal (o casal só tem despesas)                     |
| sem menção a casal                          | pessoal                                                                                 |
| "quanto vai sobrar em dezembro?"            | `get_balance_status` (dezembro = mês atual ou o próximo; depois dele não há previsão)   |
| "como fica o mês que vem?"                  | `get_balance_status`, bloco "Próximo mês" (veio, receitas, gastos, recorrentes, fim)    |

**Na dúvida, perguntar** (não chutar): contexto ambíguo ("pagamos"), valor ausente, categoria
sem correspondência razoável, data impossível, **lançamento pessoal sem banco dito** (chutar o
banco põe o gasto na conta errada sem ninguém perceber — o formulário também não pré-marca). Sinônimos de casal: "casal", "nosso", "da casa",
"conta conjunta", "dividido".

Corpus de frases de teste em `packages/mcp/test/fixtures/frases.json` (Fase 4).
