# 0028 — Status financeiro: saldo transportado pessoal e ponto de partida

**Status:** Aceito · 2026-11-29 (decisões do usuário; complementa 0006, 0010, 0019, 0024 e 0027)

## Contexto

O painel mostra cada mês isolado (receitas − despesas do mês). O usuário quer uma página nova
("Status financeiro", design em `docs/design/opcoes/opcoes-status-financeiro.pdf`) que responda
"quanto sobra — ou falta — no fim do mês", **carregando** o que sobrou ou faltou nos meses
anteriores, e mostrando quando o saldo fica mais baixo dentro do mês. Decisões do usuário:

- **Só pessoal**: somente lançamentos com `owner_id` de quem vê — nunca a metade do casal, nada de
  `household`, nada de outra pessoa.
- **Saldo transportado**: `carryIn` (fim do mês anterior) + receitas − despesas = `closing`, que
  vira o `carryIn` seguinte, desde o início (primeiro lançamento pessoal ou o ponto de partida).
- **Ponto de partida opcional** (no máximo um por usuário): data + valor com sinal, valendo para o
  **fim** daquele dia; sem ele, começa em zero e conta tudo.
- **Real × previsto**: real = data ≤ hoje (São Paulo, `Clock`); previsto = lançamentos já
  existentes com data futura + cobranças de recorrentes pessoais ativos ainda não geradas. O
  previsto nunca é gravado.
- **Sem meses futuros** (mudança do usuário no mesmo dia): a página vai só até o mês corrente,
  inclusive, com o mês corrente completo (real + previsto do mês). Lançamentos com data em meses
  futuros (parcelas de janeiro etc.) não entram em número nenhum.

## Decisão

1. **Tabela `starting_balances`** (migração `0014_starting_balances`): `owner_id not null` +
   `UNIQUE(owner_id)` (no máximo um; o próprio índice único atende a busca), `balance_on date`,
   `amount_cents bigint` **com sinal** (CHECK |valor| ≤ R$ 100 milhões — trava erro de digitação;
   a API valida igual). Não há coluna `household_id`: não existe ponto de partida do casal, e a
   regra "exatamente um de `owner_id`/`household_id`" fica satisfeita por construção (mesmo
   raciocínio de `personal_access_tokens`/`dashboard_layouts`, que têm só o usuário). RLS
   **enable + force** com política única `owner_id = app.current_user_id()` (USING e WITH CHECK);
   entra em `FORCED_RLS_TABLES` (`db:verify`). Down = `DROP TABLE` (perde os pontos de partida;
   nenhum lançamento é tocado).
2. **Excluir conta** apaga o ponto de partida explicitamente em
   `deletePersonalDataAndAnonymize` (o usuário é anonimizado, não removido; a FK `ON DELETE
CASCADE` só cobre a remoção real). Testado em unitário e integração.
3. **Domínio puro** (`domain/balance-status.ts`): `planBalanceWindow` decide a janela
   (`countFrom` = dia seguinte ao ponto de partida ou o primeiro lançamento pessoal; vazio = sem
   ponto de partida, sem lançamento pessoal até o fim do mês e sem cobrança prevista) e
   `buildBalanceTimeline` monta a tabela mês a mês, a série dia a dia do mês corrente, saldo de
   hoje, fim do mês, ponto mais baixo (menor saldo de fim de dia, real + previsto; 1ª data no
   empate) e `recoversOn` (1º dia depois do mais baixo com saldo ≥ 0, só se o mais baixo < 0).
   O ponto de partida no mês corrente faz a série começar nele; o `carryIn` da 1ª linha é o
   valor do ponto (`carryInSource = starting_point`).
4. **Agregação no banco, sem carregar o histórico**: `dateRange` (min por contexto, índice
   parcial `(owner_id, occurred_on)`), `monthlyTotals` dos meses fechados (`countFrom` → fim do
   mês anterior), `dailyTotals` do mês corrente, `totals` (contagens de "já aconteceu" / "ainda vai
   acontecer") e `recurringExpenseCount` (novo: despesas com `recurring_id` no período). Em memória
   só as listas do resto do mês corrente (até 100 por tipo; totais e contagens sempre exatos) e
   os recorrentes pessoais ativos. Tudo com `contextWhere` pessoal do scope + RLS.
5. **Previsto dos recorrentes = a mesma agenda do "Previsto do mês"** (`forecastCharges`, ADR
   0027): só cobranças ainda não geradas no mês corrente — um recorrente já gerado no mês (cursor
   no mês seguinte) não é contado de novo; mês curto → último dia. Cobranças com data ≤ ponto de
   partida são ignoradas (mesma regra dos lançamentos). **Cobrança já vencida e ainda não gerada**
   (antes da rotina das 06:00, ou rotina parada) aparece em "ainda vai acontecer" com a data dela
   e entra na série **amanhã** (no último dia do mês, no próprio dia) — o "saldo de hoje" fica só
   com o que é lançamento de fato (decisão técnica, ver Consequências).
6. **API**: `GET /api/dashboard/balance-status` (sessão ou Bearer `read`; sem parâmetros — o
   contexto é sempre o pessoal do scope) devolve tudo pronto (`balanceStatusSchema` em
   `packages/shared/src/balance-status.ts`). Ponto de partida em Preferências:
   `GET /api/me/starting-balance` (qualquer auth) e `PUT`/`DELETE` **só com sessão**
   (`config.sessionOnly`, como `PATCH /api/me`: é configuração da conta, e um token não deveria
   reescrever a base de todos os números). `PUT` cria ou substitui; data futura → 422; `DELETE`
   idempotente (204).
7. **MCP**: tool só leitura `get_balance_status` chama o mesmo `GetBalanceStatus` via
   `finance-backend.ts`; texto pt-BR com "veio de", hoje, fim do mês, ponto mais baixo e volta ao
   positivo, já aconteceu / ainda vai acontecer, aviso "nenhuma receita lançada em <mês> ainda" e
   os 3 últimos meses fechados. A descrição diz que é só pessoal (casal → `get_household_balance`)
   e manda repetir os números, não recalcular. Frases no corpus.
8. **Ponto de partida pelo Claude** (pedido do usuário no mesmo dia): `get_starting_balance` (só
   leitura), `set_starting_balance` e `clear_starting_balance` (23 tools) chamam os mesmos
   `GetStartingBalance`/`SetStartingBalance`/`DeleteStartingBalance` das rotas, com o scope do
   token (o dono é sempre quem fala). `set` recebe `amount_cents` **sem sinal** + `situation`
   (`had_money` = "tinha", `owed` = "estava devendo") — o modelo erra menos escolhendo uma
   palavra do que pondo o sinal; data futura é recusada na tool com mensagem pt-BR (e de novo no
   domínio); substituir diz qual era o anterior. `clear` é `destructiveHint` e a descrição manda
   confirmar antes. Escrita exige o escopo `write` (token pessoal `write` ou OAuth `mcp:write`),
   igual a `add_transaction`; `read` só vê. As instruções do servidor MCP citam as três.
9. **Por que o HTTP continua só com sessão**: `PUT`/`DELETE /api/me/starting-balance` seguem
   `sessionOnly`. A arquitetura não exige abrir: o MCP não passa pelas rotas HTTP (chama os casos
   de uso direto no `finance-backend.ts`), então a tool funciona sem mudar a rota. Manter evita que
   um token pessoal cru (`curl`, script) reescreva a base de todos os números do status fora do
   canal que tem descrição para o modelo, confirmação e recusa de data futura — o mesmo motivo de
   `PATCH /api/me` ser só sessão. A leitura (`GET`) aceita token.

## Consequências

- A conta aberta fecha sempre: `carryIn + happened.income − happened.expense + upcoming.income −
upcoming.expense = closing`, e o último ponto da série = `closing` (exceto no último dia do mês
  com cobrança vencida ainda não gerada, quando ela entra no próprio dia — então também fecha).
- Mudar o ponto de partida ou lançar algo antigo muda o histórico inteiro na hora (nada é
  "fechado"/gravado por mês) — é o comportamento esperado de um saldo derivado.
- Meses passados sem lançamento aparecem na tabela (o saldo atravessa o mês sem mudar).
- O mês corrente usa o mês inteiro dos lançamentos já existentes; o resto do painel continua com
  as regras dele (mês corrente até hoje — ADR 0024). Os dois números são diferentes de propósito.
- Testes: unitários com o exemplo do design (veio −R$ 6.395,53, hoje −R$ 7.110,13, fim de
  dezembro R$ 801,48, mais baixo −R$ 10.298,83 em 14/12, volta ao positivo 15/12), mês curto,
  ponto de partida (fim do dia, no mês corrente, hoje = último dia), recorrente gerado não
  duplica, parcela do mês seguinte fora, cobrança de hoje antes da rotina, vazio; integração com
  o mesmo exemplo pela API, isolamento (outro membro do casal, seed Sandro/Laura, despesa do casal
  não muda nada), RLS da tabela nova, token `read` (lê; não altera o ponto de partida → 403),
  excluir conta e as tools MCP (status; ver/definir/substituir/remover o ponto de partida; `read`
  não escreve; outro membro do casal não vê nem altera o ponto de partida de ninguém).
