---
name: dominio-financeiro
description: Regras de negócio financeiras do projeto — tipos de transação, categorias, orçamento, parcelamento, regras do casal (50/50, quem pagou, acerto acumulado, privacidade) e interpretação de frases em pt-BR ("ontem", "50 conto", "R$ 1.200,50", "no casal"). Use ao implementar regras de domínio, casos de uso, tools MCP ou testes com frases reais.
---

# Domínio financeiro

## Transação

- `type`: `expense` | `income`. `amount_cents > 0` (o tipo dá o sinal).
- Contexto: **pessoal** (`owner_id`) ou **casal** (`household_id`) — exatamente um.
- Campos: valor, tipo, categoria, data (`occurred_on`), descrição, forma de pagamento
  (`pix`, `debit`, `credit`, `cash`, `boleto`, `transfer`, `other`), `created_by`.
- **Parcelamento** ("em 10x"): gera N transações mensais vinculadas por `installment_group_id`,
  `installment_number`/`installment_total`, mesmo dia (ou último dia do mês). Valor dividido em
  centavos; resto vai para a 1ª parcela. Sem gestão de fatura no v1.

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

## Interpretação de frases (pt-BR) — usada pelo Claude via MCP

| Frase                                      | Interpretação                                                                           |
| ------------------------------------------ | --------------------------------------------------------------------------------------- |
| "gastei 45 no iFood ontem"                 | expense 4500, Restaurantes e delivery, data = hoje−1 (São Paulo), desc "iFood", pessoal |
| "recebi 3.200 de salário"                  | income 320000, Salário, hoje                                                            |
| "50 conto de uber"                         | expense 5000, Transporte                                                                |
| "R$ 1.200,50"                              | 120050 centavos (ponto = milhar, vírgula = decimal)                                     |
| "1,5k" / "2 mil" / "mil e duzentos"        | 150000 / 200000 / 120000                                                                |
| "anteontem", "sexta passada", "dia 5"      | datas relativas; "dia 5" no futuro → mês anterior                                       |
| "gastei 200 no mercado, conta do casal"    | casal, paid_by = quem fala                                                              |
| "a Ana pagou 120 da luz do casal"          | casal, paid_by = Ana (membro)                                                           |
| "comprei uma TV de 3 mil em 10x no cartão" | 10 parcelas de 30000, forma `credit`                                                    |
| sem menção a casal                         | pessoal                                                                                 |

**Na dúvida, perguntar** (não chutar): contexto ambíguo ("pagamos"), valor ausente, categoria
sem correspondência razoável, data impossível. Sinônimos de casal: "casal", "nosso", "da casa",
"conta conjunta", "dividido".

Corpus de frases de teste em `packages/mcp/test/fixtures/frases.json` (Fase 4).
