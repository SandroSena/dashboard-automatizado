---
name: dataviz-financeiro
description: Qual gráfico usar para cada pergunta financeira, paleta, formatação de moeda/percentual/datas em pt-BR e padrões de tooltip, eixo e estados vazios. Use ao criar ou revisar qualquer gráfico, KPI ou tabela numérica do dashboard. Complementa a skill de sessão `dataviz`.
---

# Dataviz financeiro

## Pergunta → forma

| Pergunta                            | Forma                                                          | Observações                                                       |
| ----------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------- |
| Quanto sobrou/gastei/recebi no mês? | **KPI tile**                                                   | Valor grande + variação vs mês anterior (seta + %, cor semântica) |
| Taxa de poupança                    | KPI com %                                                      | `(receitas − despesas) / receitas`; se receitas = 0 → "—"         |
| Para onde foi o dinheiro?           | **Barras horizontais** ordenadas                               | Rosca só com ≤ 5 fatias; agrupar resto em "Outros"                |
| Como evoluiu?                       | **Linha/área** mensal                                          | Até 12–13 meses; eixo X mensal `nov/26`                           |
| Fluxo de caixa                      | **Barras divergentes** (receita ↑, despesa ↓) + linha de saldo |                                                                   |
| Comparação com mês anterior         | Barras agrupadas ou _slope_                                    | Por categoria                                                     |
| Maiores gastos                      | **Tabela/lista** ranqueada                                     | Não é gráfico                                                     |
| Orçamento x realizado               | **Barra de progresso/bullet** por categoria                    | > 100% em `--color-negative`, 80–100% em warning                  |
| Eu x esposa (casal)                 | **Barras agrupadas por pessoa** + linhas mês a mês             | Cores `--color-member-a/b`                                        |
| Saldo do acerto                     | Texto direto: "Fulana deve R$ X para você"                     | Sem gráfico                                                       |

## Formatação (pt-BR)

- Moeda: `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })` → `R$ 1.234,56`.
- Eixos: formato compacto `R$ 1,2 mil`, `R$ 3,4 mi` (`notation: 'compact'`).
- Percentual: 1 casa (`12,5%`); variação com sinal (`+8,2%`).
- Datas: `24 nov` (curta), `novembro de 2026` (título), `nov/26` (eixo).
- Sempre `tabular-nums`; valores alinhados à direita em tabelas.
- Valores chegam em **centavos** — converter só na formatação (`cents / 100`).

## Padrões de marca

- Paleta categórica `--chart-1..8` (validada para daltonismo); categoria mantém a mesma cor em
  todos os gráficos (atribuída por `system_key`/id estável, não por posição).
- Tooltip: título (categoria/mês) + valor formatado + % do total.
- Grid horizontal sutil; sem bordas pesadas; sem 3D; sem eixo Y duplo.
- **Estados**: skeleton com a forma do gráfico; vazio com texto + ação ("Lance seu primeiro gasto");
  erro com retry.
- Acessibilidade: cada gráfico tem título, resumo textual (`aria-describedby`) e opção de ver como
  tabela.
- Privacidade: gráficos do casal usam **apenas** dados do endpoint do casal.
