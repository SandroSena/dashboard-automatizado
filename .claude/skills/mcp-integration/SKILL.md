---
name: mcp-integration
description: Como o servidor MCP (packages/mcp) expõe tools para o Claude, como cada tool mapeia para casos de uso da API, autenticação (OAuth e token pessoal), descrições das tools e configuração no claude.ai, Claude Desktop e Claude Code. Use ao criar/alterar tools MCP ou configurar o conector.
---

# MCP integration

## Arquitetura (ADR 0013)

- `packages/mcp` exporta `createMcpServer(deps)` com as tools; as tools chamam **casos de uso**
  da API com o `AccessScope` do usuário autenticado.
- A API monta em `POST /mcp` com Streamable HTTP **stateless** (serverless na Vercel).
- Auth: OAuth (conector claude.ai → também no celular) ou `Authorization: Bearer fin_pat_…`
  (Claude Code/Desktop). Ver skill `auth-security`.

## Tools

| Tool                                        | Caso de uso         | Notas                                                                                                                                                             |
| ------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `add_transaction`                           | CreateTransaction   | `amount_cents`, `type`, `category`, `occurred_on`, `description`, `payment_method?`, `context: personal\|household`, `household_id?`, `paid_by?`, `installments?` |
| `list_transactions`                         | ListTransactions    | filtros: período, categoria, contexto, busca, limite                                                                                                              |
| `update_transaction` / `delete_transaction` | Update/Delete       | por id retornado nas listagens                                                                                                                                    |
| `get_summary`                               | GetMonthlySummary   | mês + contexto; inclui por categoria                                                                                                                              |
| `list_categories`                           | ListCategories      | do contexto; nomes + apelidos                                                                                                                                     |
| `set_budget`                                | SetBudget           | categoria + mês + valor                                                                                                                                           |
| `list_households`                           | ListHouseholds      | membros com nomes (para `paid_by`)                                                                                                                                |
| `get_household_balance`                     | GetHouseholdBalance | saldo acumulado e quem deve a quem                                                                                                                                |
| `register_settlement`                       | RegisterSettlement  | acerto entre membros                                                                                                                                              |

## Regras para descrições das tools

- Escritas para o modelo: dizer **quando** usar e como preencher, em pt-BR com exemplos.
- `add_transaction`: "Valores em centavos inteiros. Datas ISO no fuso America/Sao_Paulo. Sem
  menção a casal → `personal`. Se o contexto, valor ou categoria for ambíguo, PERGUNTE ao
  usuário antes de chamar." Chamar `list_categories` se não souber a categoria.
- Saídas curtas e legíveis + dados estruturados: "Lançado: R$ 45,00 · Restaurantes e delivery ·
  23/11 · Pessoal".
- Erros de validação retornam mensagem acionável (o modelo corrige e tenta de novo).
- Tools nunca expõem dados pessoais de outro membro (mesmo scope/RLS das rotas).

## Configuração

- **claude.ai / celular**: Configurações → Conectores → adicionar conector personalizado com URL
  `https://<app>/mcp` → login OAuth.
- **Claude Code**: `claude mcp add --transport http financas https://<app>/mcp --header
"Authorization: Bearer fin_pat_…"`.
- **Claude Desktop**: conector remoto pela mesma URL, ou entrada stdio local em dev.

## Testes

- Unitários das tools com casos de uso falsos.
- Integração: chamar `/mcp` com token de A e verificar que nada de B aparece.
- E2E com corpus de frases reais (`dominio-financeiro`).
