---
name: mcp-integration
description: Como o servidor MCP (packages/mcp) expõe tools para o Claude, como cada tool mapeia para casos de uso da API, autenticação (OAuth e token pessoal), descrições das tools e configuração no claude.ai, Claude Desktop e Claude Code. Use ao criar/alterar tools MCP ou configurar o conector.
---

# MCP integration

## Arquitetura (ADR 0013, 0021)

- `packages/mcp` (`@repo/mcp`, SDK **v2** `@modelcontextprotocol/server@2.4.0`) exporta
  `createMcpServer(ctx)` / `createMcpHttpHandler()` e as tools. Não conhece banco nem HTTP: recebe
  um `McpContext { backend: FinanceBackend, canWrite, today, onError }`.
- A API implementa o `FinanceBackend` em `apps/api/src/interfaces/mcp/finance-backend.ts`
  chamando os **mesmos casos de uso** das rotas com o `AccessScope` do token, validando com os
  schemas de `@repo/shared` e convertendo erros de domínio em `McpUserError` (mensagem pt-BR).
- Montagem: `apps/api/src/interfaces/http/mcp.routes.ts` — `POST/GET/DELETE /mcp`, Streamable
  HTTP **stateless** (instância por requisição, `responseMode: 'json'`, clientes 2025 e
  2026-07-28; GET/DELETE → 405). A rota autentica sozinha (`config.ownAuth`).

## Rotas

| Rota                                                                          | O quê                                                                              |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `POST /mcp`                                                                   | MCP. `Bearer fin_pat_…` (token pessoal) ou `Bearer fin_oat_…` (OAuth)              |
| `GET /.well-known/oauth-protected-resource[/mcp]`                             | RFC 9728: `resource = <origem>/mcp`, `authorization_servers = [<origem>/api/auth]` |
| `GET /.well-known/oauth-authorization-server[/api/auth]`                      | RFC 8414 (Better Auth `oauth-provider`)                                            |
| `GET /api/auth/oauth2/authorize` · `POST …/token` · `…/register` · `…/revoke` | OAuth 2.1 (PKCE S256; DCR só com callback do Claude/loopback)                      |
| `GET /api/oauth/pending`                                                      | destino do provedor → guarda o pedido → `/autorizar?pedido=`                       |
| `GET /api/oauth/requests/:id` · `POST …/decision`                             | tela de consentimento do front (contrato: `docs/mcp-oauth-contract.md`)            |
| `GET /api/oauth/connections` · `DELETE …/:id`                                 | Configurações → "Conexões do Claude" (revoga na hora)                              |

401 do `/mcp` sem token: `WWW-Authenticate: Bearer resource_metadata="<origem>/.well-known/oauth-protected-resource/mcp", scope="mcp:read mcp:write"`.
Escopos OAuth: `mcp:read` → `read`, `mcp:write` → `write` (mesmos do token pessoal),
`offline_access` (refresh). Tokens: acesso opaco 15 min, refresh rotativo 30 dias, só hash no banco.

## Tools

| Tool                       | Caso de uso                               | Notas                                                                                                                                                                                                                                                                                                    |
| -------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `add_transaction`          | CreateTransaction                         | `type`, `amount_cents`, `category` (nome/apelido/system_key), `occurred_on?` (hoje), `description`, `payment_method?`, `bank` (obrigatório no pessoal, proibido no casal — sem banco dito → perguntar), `context`, `household?`, `paid_by?` (nome/"eu"; padrão quem fala), `installments?` (valor total) |
| `list_transactions`        | ListTransactions                          | `context` all/personal/household, `month` ou `from`/`to`, `category` (exige contexto), `type`, `search`, `bank` (`none` = pessoais sem banco; com `bank` o casal nunca aparece), `installments_only` (só parcelados, inclusive futuros), `limit`, `cursor`                                               |
| `search_transactions`      | SearchTransactions                        | só procura (nunca cria)                                                                                                                                                                                                                                                                                  |
| `get_installment_purchase` | GetInstallmentPurchase                    | só leitura; por `id` de qualquer parcela, `group_id` ou `search` (exatamente um); total, já passou (hoje conta), falta pagar, próxima, quando termina; `search` com mais de uma compra → lista para perguntar; só pessoais de quem fala ou do casal ativo (ADR 0024)                                     |
| `update_transaction`       | GetTransaction + UpdateTransaction        | por id; categoria resolvida no contexto do lançamento; `bank` só em pessoal (não remove); `scope` this/following/all (lote só categoria/descrição/forma/banco/quem pagou — valor/data/tipo só parcela a parcela; texto diz quantas parcelas mudaram; sem "só esta ou todas" → perguntar)                 |
| `delete_transaction`       | DeleteTransaction                         | `scope` this/following; confirmar com o usuário antes                                                                                                                                                                                                                                                    |
| `get_summary`              | GetMonthlySummary + GetSpendingByCategory | mês + contexto                                                                                                                                                                                                                                                                                           |
| `get_balance_status`       | GetBalanceStatus                          | só leitura; **só pessoal**, mês corrente **e o próximo** (veio, hoje, fim, resultado do mês, mais baixo/volta ao positivo; próximo: veio, lançados, recorrentes, resultado, fim; aviso sem receita; 3 últimos meses); depois, sem previsão; casal → `get_household_balance` (ADR 0028)                   |
| `get_starting_balance`     | GetStartingBalance                        | só leitura; ponto de partida de quem fala ou "não tem" (ADR 0028)                                                                                                                                                                                                                                        |
| `set_starting_balance`     | SetStartingBalance                        | `date` (até hoje; futuro → recusa pt-BR antes do backend), `amount_cents` **sem sinal** + `situation` `had_money`/`owed` (o sinal vem daí); vale para o fim do dia; substitui o anterior e diz qual era; falta valor/situação → perguntar                                                                |
| `clear_starting_balance`   | DeleteStartingBalance                     | destructiveHint, confirmar antes citando data e valor; idempotente ("nada mudou")                                                                                                                                                                                                                        |
| `list_categories`          | ListCategories                            | nomes, system_key, apelidos                                                                                                                                                                                                                                                                              |
| `set_budget`               | SetBudget                                 | categoria de despesa + mês (padrão atual) + valor                                                                                                                                                                                                                                                        |
| `list_households`          | GetMe                                     | membros por nome; ex-membros separados                                                                                                                                                                                                                                                                   |
| `get_household_balance`    | GetHouseholdBalance                       | frase do ponto de vista de quem pergunta                                                                                                                                                                                                                                                                 |
| `register_settlement`      | RegisterSettlement                        | `from`/`to` por nome ou "eu"; acerto não é gasto                                                                                                                                                                                                                                                         |
| `create_category`          | CreateCategory                            | sempre **pessoal** de quem fala; `name`, `kind` (padrão expense), `aliases?`; cor escolhida no servidor; nome repetido → "já existe" (`created: false`), nada criado                                                                                                                                     |
| `rename_category`          | UpdateCategory (`personalOnly`)           | `category` (id/nome exato/apelido — sem parcial), `new_name?`, `aliases?` (lista completa); casal → recusa ("tela Categorias"); id de outra pessoa → não encontrada                                                                                                                                      |
| `add_recurring`            | CreateRecurringExpense                    | valor fixo; `type` expense (padrão) ou income (**só pessoal**; casal → recusa); `day_of_month`, `starts_on?`, `bank` como no lançamento; casal pago por quem fala; texto traz próximas datas e "Já lancei o de hoje" se a cobrança é hoje                                                                |
| `list_recurring`           | ListRecurringExpenses                     | `context` all/personal/household, `status` (padrão active); linha com tipo ("Receita · …"), dia, próximo, quantos lançados e id; total de receitas por mês                                                                                                                                               |
| `update_recurring`         | GetRecurringExpense + UpdateRecurring…    | por id, sem `type` (imutável); vale do próximo lançamento não feito; gerados não mudam; cancelado → recusa                                                                                                                                                                                               |
| `cancel_recurring`         | CancelRecurringExpense                    | destructiveHint, confirmar antes; sem reativar                                                                                                                                                                                                                                                           |
| `delete_category`          | DeleteCategory (`personalOnly`)           | destructiveHint, confirmar antes; só criada pelo usuário e sem lançamentos (orçamentos vão junto); padrão/com lançamentos → orientar arquivar pela tela                                                                                                                                                  |

Regras para descrições/respostas:

- Escritas para o modelo, em pt-BR, dizendo **quando** usar e como preencher, com exemplos.
  Valores em centavos inteiros; datas ISO em America/Sao_Paulo — "Hoje é AAAA-MM-DD (dia da
  semana)…" vai no texto das tools (o factory roda por requisição).
- Sem menção a casal → `personal`. Ambíguo → **perguntar** antes de chamar. Nunca "chutar"
  categoria, membro ou casal: a resolução falha com a lista de opções.
- Resposta curta + `structuredContent`: "Lançado: R$ 45,00 · Restaurantes e delivery · 23/11 ·
  Pessoal". Erros acionáveis (`isError: true`); erro inesperado → mensagem genérica e log só com
  nome da tool + tipo do erro.
- Recorrentes: só valor fixo — despesa, ou receita **só pessoal** (salário fixo). As descrições
  **proíbem** valor variável (luz, água, gás, salário com extras/PJ) e receita no casal, e
  mandam perguntar se o valor é sempre o mesmo — o modelo tende a aceitar "todo dia 10" ao pé da
  letra, e um recorrente errado lança errado todo mês. `list_transactions`/`search_transactions`
  marcam "recorrente" nas linhas com `recurringId`.
- Escopo `read` → tools de escrita respondem pedindo para reconectar com "Permitir lançar e alterar".
- Ponto de partida: pelo MCP vale com escopo `write` (como `add_transaction`); na API HTTP o
  `PUT`/`DELETE /api/me/starting-balance` seguem só com sessão (token pessoal cru não reescreve a
  base do status fora das tools, que têm descrição, confirmação e recusa de data futura).
- Corpus de frases: `packages/mcp/test/fixtures/frases.json` (args precisam passar nos schemas
  `TOOL_INPUT_SCHEMAS`; o teste executa cada um contra um backend falso).

## Configuração

- **claude.ai / celular**: claude.ai → Personalizar (Customize) → Conectores → "+ Adicionar" →
  "Adicionar conector personalizado" → nome "Finanças", URL
  `https://financas-familia-sena.vercel.app/mcp` (exatamente, sem barra no fim) → Continuar →
  Autenticação "Entrar agora"; Cliente OAuth: o padrão **"Use Claude's published identity"** (CIMD)
  ou "Registrar automaticamente" (DCR) — os dois funcionam → Adicionar →
  login do Finanças → tela "Conectar o Claude ao Finanças" → Permitir. No app do celular o
  conector já aparece (mesma conta); ative-o na conversa pelo "+" → Conectores.
- **Claude Code**: `claude mcp add --transport http financas https://financas-familia-sena.vercel.app/mcp --header "Authorization: Bearer fin_pat_…"`
  (token em Configurações → Tokens; `read` = só consulta). Sem `--header`, o Claude Code faz o
  OAuth pelo navegador (loopback) e a conexão aparece em "Conexões do Claude".
- **Claude Desktop**: conectores remotos vêm da conta do claude.ai (mesmo passo acima).
- **Dev local**: com token pessoal, `http://localhost:3000/mcp` (API direta; o Vite só repassa
  `/api`). O OAuth local usa o recurso `<BETTER_AUTH_URL>/mcp` (`http://localhost:5173/mcp`), que
  só funciona se o Vite também repassar `/mcp` e `/.well-known` para a API (ajuste do front).

## Testes

- Unitários (`packages/mcp/test`): cliente MCP real do SDK contra `createMcpHttpHandler`
  in-process com `FakeBackend` (tools, erros, escopo read, eras 2025/2026, corpus de frases).
- API unit (`apps/api/test/unit/oauth-mcp.test.ts`): `AuthenticateOAuthToken`, redirect URIs,
  conexões, adaptador MCP → casos de uso.
- Integração (`apps/api/test/integration/mcp-oauth.test.ts`, `mcp-isolation.test.ts`): fluxo
  OAuth completo (DCR → authorize PKCE → consentimento → token → `/mcp` → refresh → revogação),
  recusas, rate limit, token pessoal read/write e **isolamento via MCP** (pessoais de outro
  membro nunca aparecem; ex-membro sem casal; outro casal → não encontrado).
