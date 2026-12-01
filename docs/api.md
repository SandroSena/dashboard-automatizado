# API e MCP — referência

Detalhe das rotas, campos e revisões. As regras de produto ficam no `CLAUDE.md`; o contrato
(schemas Zod) em `packages/shared`; OpenAPI em `GET /api/openapi.json` fora de produção.

## API (rotas em `/api`)

- Auth: cookie de sessão (mutações exigem `Origin` da própria origem) **ou**
  `Authorization: Bearer fin_pat_…` (escopo `read` = só GET; cookie ignorado quando há bearer).
  Rotas de conta/tokens/sair do casal/aceitar convite são só com sessão (`config.sessionOnly`).
- Grupos: `me` (GET/PATCH/DELETE), `tokens`, `transactions` (+ `search`), `categories`,
  `budgets`, `dashboard/*` (summary, spending-by-category, evolution, cash-flow, top-expenses,
  budget-vs-actual, consolidated, upcoming-installments, month-range, daily, layout, spending-by-bank, recurring-forecast, balance-status), `households/*`
  (members, invites, balance, spending-by-member, settlements, leave), `invites/preview|accept`.
- Contexto nas queries: `context=personal|household&householdId=…` (casal fora do scope → 404).
- "Hoje" vem do `Clock` (São Paulo); mês em andamento é contado até hoje; mês futuro conta o já
  lançado (`monthStatus`); seletor até `month-range.maxSelectableMonth` (≤ 24 meses à frente).
- Recorrentes (ADR 0027): `GET/POST /api/recurring`, `GET/PATCH /api/recurring/:id`,
  `POST /api/recurring/:id/cancel` (`context`/`householdId`/`status`); DTO traz `type`,
  `nextOccurrences` e `generatedCount`; lançamento gerado tem `recurringId`. `type` no POST:
  `expense` (padrão; pessoal ou casal) ou `income` (**só pessoal**, valor fixo — migração 0016,
  revisão 2026-12-01; casal → 400; categoria de outro tipo → 422); imutável (PATCH com outro
  `type` → 422). `summary`: `monthlyTotalCents` (só despesas), `monthlyIncomeCents` (receitas;
  casal sempre 0), `yourShareCents` (só casal, só despesas).
  "Previsto do mês": `GET /api/dashboard/recurring-forecast` (`context`/`householdId`/`month`/`consolidated`)
  = cobranças de **despesas** recorrentes ainda não geradas no mês (receitas recorrentes nunca) + `spentSoFarCents` (corrente 1º..hoje; futuro = tudo já
  lançado no mês) + "Ainda vai cair" `forecastCents` = `recurringCents` + `scheduledCents`
  (despesas já lançadas com data depois de hoje no mês em andamento; receitas nunca; revisão
  2026-11-29) → `projectedTotalCents` (casal: `yourShare` com os mesmos campos); o previsto não
  entra em nenhum outro total. Conta completa do painel: `GET …/recurring-forecast/details`
  (mesma query e totais + listas `spent`/`scheduled`/`recurring` com `count`/`totalCents` exatos,
  até 500 linhas cada, `truncated`; linha = `TransactionDto` + `yourShareCents`).
- Status financeiro (ADR 0028, migração 0014): `GET /api/dashboard/balance-status` (sem
  parâmetros; **só pessoal** do scope — nunca o casal nem a metade) = saldo transportado mês a mês
  (`carryIn` + receitas − despesas = `closing`) do 1º lançamento pessoal ou do ponto de partida
  até o **próximo mês** (só um à frente — revisão 2026-11-29; lançamentos depois do fim do
  próximo mês não entram), com o mês corrente real + previsto (lançados com data futura no mês +
  recorrentes não gerados — despesas em `upcoming.recurring`, receitas recorrentes pessoais em
  `upcoming.recurringIncome`, somadas em `incomeCents`; `launchedIncomeCents` = só lançadas;
  revisão 2026-12-01), saldo de hoje, ponto mais baixo/volta ao positivo e série dia a dia
  (esses **só do corrente**), e `next` = próximo mês todo previsto (veio = fim do corrente +
  receitas/despesas lançadas nele ± recorrentes daquele mês pela agenda do `forecastCharges`, com
  listas `income`/`expenses`/`recurring`/`recurringIncome` e `launchedIncomeCents`); `monthResultCents` (receitas − despesas, sem o saldo anterior) nos dois; tabela com
  `status` `past|current|next`. Tudo começando no próximo mês não é "vazio". Ponto de partida
  (Preferências, no máx. 1, vale para o fim do dia): `GET/PUT/DELETE /api/me/starting-balance`
  (PUT/DELETE só sessão; data futura → 422) e pelo Claude (`get/set/clear_starting_balance`, write
  como as outras escritas). Excluir conta apaga o ponto de partida.
- Foto de perfil (ADR 0030, migração 0015 `user_avatars`): `PUT /api/me/avatar` (JSON
  `{ image: <base64> }`, ≤ 100 KB, tipo pelos magic bytes — só JPEG/PNG/WebP; só sessão),
  `DELETE /api/me/avatar` (só sessão) e `GET /api/users/:id/avatar?v=` (o próprio ou membro
  **ativo** do mesmo casal; o resto → 404). `avatarUrl` no `/me` e nos membros (ex-membro `null`).
  O front corta no centro e reduz para 512×512 antes de enviar; sem tool MCP.
- Parcelas: `GET /api/transactions/installments/:groupId` (compra inteira) e
  `GET /api/transactions?installments=only` — ADR 0024.
- Editar parcelado: `PATCH /api/transactions/:id` com `scope` no corpo (`this`|`following`|`all`;
  decidido em 2026-11-28) → `updatedCount`. Em lote só categoria, descrição (cada parcela mantém o
  seu "(n/t)"), forma de pagamento, banco e quem pagou; valor/data/tipo só parcela a parcela (422).
- Banco: filtro `bank` (`none` = só pessoais sem banco); `dashboard/spending-by-bank` só pessoal
  (sem metade do casal).
- Convite: link `<origem>/convite#<token>` (token só no fragmento/corpo, nunca em URL da API).
- OAuth/consentimento/conexões: `/api/oauth/*` (contrato do front em `docs/mcp-oauth-contract.md`).

## MCP + OAuth do Claude (Fase 4, ADR 0021 — skill `mcp-integration`)

- `/mcp` (fora de `/api`): Streamable HTTP stateless (SDK `@modelcontextprotocol/server@2.4.0`),
  23 tools em `packages/mcp` (inclui `get_installment_purchase`, só leitura — ADR 0024,
  `add/list/update/cancel_recurring` — ADR 0027, `get_balance_status` e
  `get/set/clear_starting_balance` — ADR 0028) que
  chamam os **mesmos casos de uso** via `apps/api/src/interfaces/mcp/finance-backend.ts` com o
  scope do token. Auth:
  `Bearer fin_pat_…` (token pessoal) ou `Bearer fin_oat_…` (OAuth); sem token → 401 com
  `WWW-Authenticate … resource_metadata=` (`/.well-known/oauth-protected-resource/mcp`).
- OAuth 2.1: `@better-auth/oauth-provider@1.7.28` em `/api/auth/oauth2/{authorize,token,register,revoke}`
  (só esses expostos), PKCE S256, registro dinâmico restrito ao callback do Claude/loopback,
  tokens opacos (15 min / refresh rotativo 30 dias, só hash). Login/consentimento no front em
  `/autorizar?pedido=` (via `/api/oauth/pending`). Recurso = `<BETTER_AUTH_URL>/mcp`.
- Conector no claude.ai: Personalizar → Conectores → adicionar personalizado com
  `https://financas-familia-sena.vercel.app/mcp` (cliente OAuth: o padrão "identidade publicada do
  Claude" usa CIMD; "Registrar automaticamente" usa DCR — os dois funcionam).
- Endpoints OAuth máquina a máquina (`/api/auth/oauth2/{token,register,revoke}`) não exigem
  `Origin` (o cookie é descartado na ponte); rotas de sessão continuam exigindo.
  Claude Code: `claude mcp add --transport http financas <origem>/mcp --header "Authorization: Bearer fin_pat_…"`.
- Categorias pelo Claude (`create_category`/`rename_category`/`delete_category`): **só as pessoais**
  de quem fala (cor escolhida no servidor; casal → "pela tela Categorias"); excluir segue o
  `DeleteCategory` (só criada pelo usuário e sem lançamentos; orçamentos vão junto).
- Corpus de frases pt-BR → args das tools: `packages/mcp/test/fixtures/frases.json` (testado).
