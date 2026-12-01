# 0028 — Status financeiro: saldo transportado pessoal e ponto de partida

**Status:** Aceito · 2026-11-29 (decisões do usuário; complementa 0006, 0010, 0019, 0024 e 0027) ·
**revisado** no mesmo dia: mostra também o **próximo mês** (seção "Revisão 2026-11-29: próximo mês")

## Contexto

O painel mostra cada mês isolado (receitas − despesas do mês). O usuário quer uma página nova
("Status financeiro", design em `opcoes-status-financeiro.pdf`, fora do repositório) que responda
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
- **Sem meses futuros** (mudança do usuário no mesmo dia; **revisto** para um mês à frente — ver
  "Revisão 2026-11-29: próximo mês"): a página vai só até o mês corrente,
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

## Revisão 2026-11-29: próximo mês

**Por quê (usuário).** Sandro recebe no dia 15 e lança o salário à mão com essa data; nenhum lugar
mostrava "salário − gastos lançados − recorrentes = quanto sobra no mês", e o status parava no mês
corrente — nos últimos dias do mês o que importa já está no seguinte. Laura recebe no início do
mês: a mudança tem de ser **neutra** (sem ciclo por dia de pagamento, sem fatura de cartão, sem
receita recorrente).

**Por que revisão aqui, e não um ADR 0029.** É a mesma funcionalidade, o mesmo contrato e o mesmo
caso de uso; muda só o limite da janela ("Sem meses futuros" vira "até o próximo mês") e entra um
número derivado. Não há tecnologia, tabela nem migração nova. Manter no 0028 evita que quem leia a
decisão original não veja que ela foi revista.

**Decisão.**

1. **Dois meses: o corrente e o próximo.** Só **um** mês à frente; lançamentos com data depois do
   fim do próximo mês continuam fora de qualquer número.
2. **Próximo mês (`next`, só pessoal, todo previsto)**: `carryInCents` = `current.closingCents`;
   receitas = receitas pessoais já lançadas com data nele; gastos = despesas pessoais lançadas com
   data nele (parcelas e outras) + cobranças dos recorrentes pessoais ativos daquele mês pela
   **mesma agenda do `forecastCharges`** (já aceita mês futuro, respeita início e cancelamento,
   mês curto → último dia; o cursor impede duplicar com o que já foi gerado). Fim = veio +
   receitas − gastos. `hasIncome` para o aviso "Nenhuma receita lançada em <mês> ainda". Listas
   `income`, `expenses` e `recurring` no mesmo formato e com o mesmo limite de 100 itens do
   `upcoming` do corrente (totais e contagens sempre exatos). Nada é gravado.
3. **Resultado do mês** (`monthResultCents`, no corrente e no próximo) = receitas do mês inteiro −
   gastos lançados − recorrentes que ainda vão cair, **sem** o saldo anterior;
   `carryInCents + monthResultCents = closingCents`. Não depende da data dentro do mês, por isso
   serve tanto a quem recebe no dia 15 quanto a quem recebe no dia 1.
4. **Tabela `months`** ganha a linha do próximo mês com `status: 'next'` (sempre a última; fonte
   `previous_month`).
   **Toda linha** (inclusive `past`) traz `monthResultCents` = receitas − despesas do mês.
   4a. **Cartão do corrente no mesmo formato do próximo** (pedido do front no mesmo dia, para não
   fazer conta no cliente — regra 7): `current.launchedExpenseCents` = despesas lançadas no mês
   inteiro (já aconteceu + com data futura; sem os recorrentes a cair, de modo que
   `expenseCents = launchedExpenseCents + upcoming.recurring.totalCents`) e listas
   `current.income`/`current.expenses` do **mês inteiro** (dias contados — com ponto de partida no
   mês, só depois dele), mesmo formato e limite de 100 do `next`. Não há `launchedIncomeCents`:
   receita nunca é recorrente, então `incomeCents` já é "receitas lançadas" (**revisto em
   2026-12-01**: com receita recorrente pessoal, entra `launchedIncomeCents` — ver a última seção). `next` ganha
   `launchedExpenseCents` (= `expenses.totalCents`) por simetria. `happened`/`upcoming` ficam
   (o MCP e a série continuam usando).
5. **"Hoje", `daily`, ponto mais baixo e `recoversOn` continuam só do mês corrente** (preferência do
   usuário; a série não se estende ao próximo mês).
6. **Vazio**: passa a considerar até o fim do próximo mês — sem ponto de partida, sem lançamento
   pessoal até lá e sem recorrente a cair no corrente nem no próximo. **Se tudo começa no próximo
   mês** (1º lançamento pessoal ou 1º recorrente só nele), o status **não** fica vazio: o mês
   corrente aparece zerado (veio 0, série plana em 0, `happened.period` e `upcoming.period`
   `null`), `countedFrom` é a data do 1º lançamento (ou o dia 1 do próximo, se só há recorrente) e
   o próximo mês traz os números. Assim quem acabou de lançar uma parcela de dezembro em novembro
   já vê o efeito.
7. **MCP**: `get_balance_status` traz o bloco "Próximo mês — <mês>/<ano>" (veio, receitas já
   lançadas, gastos já lançados, recorrentes, resultado com sinal, fim previsto e o aviso sem
   receita) e a linha "Resultado de <mês>" no corrente; a descrição deixa de dizer "Não mostra
   meses futuros" e diz que só vai até o próximo mês (depois dele não há previsão — o modelo não
   deve somar parcelas por conta própria). Instruções do servidor e corpus atualizados
   ("quanto vai sobrar em dezembro?", "como fica o mês que vem?").

**Não muda.** Só pessoal (nunca o casal nem a metade), escopo do token/sessão + RLS, ponto de
partida, recorrente só despesa fixa, crédito conta na data do lançamento, painel e "Previsto do
mês" iguais. **Sem migração**: o próximo mês usa as mesmas agregações (`totals` do período) e a
listagem já existentes, com o índice parcial `(owner_id, occurred_on)`.

**Consequências.**

- A conta fecha nos dois meses: `next.carryInCents = current.closingCents` e
  `next.carryInCents + next.incomeCents − next.expenseCents = next.closingCents`, com
  `next.expenseCents = next.expenses.totalCents + next.recurring.totalCents`.
- Um recorrente com cursor no mês corrente aparece **nos dois** meses (a cobrança deste mês ainda
  não gerada e a do próximo) — é o que vai acontecer; um já gerado neste mês aparece só no próximo.
- Testes com os números reais do usuário: hoje 29/11/2026 → novembro fecha −R$ 6.395,53; dezembro
  receitas R$ 12.999,84, gastos lançados R$ 3.398,30, recorrentes R$ 3.574,50, resultado
  +R$ 6.027,04, fim −R$ 368,49. Hoje **02/12/2026** (escolhido por ser antes da 1ª cobrança de
  dezembro, dia 3: os R$ 3.574,50 de dezembro ainda não foram gerados e contam no corrente, que
  continua fechando em −R$ 368,49) → janeiro veio −R$ 368,49, sem receita (aviso), gastos lançados
  R$ 2.894,09, recorrentes R$ 3.574,50, resultado −R$ 6.468,59, fim −R$ 6.837,08. Também: virada de
  ano, mês curto (dia 31 → 28/02), recorrente que começa no próximo mês / depois dele / cancelado,
  ponto de partida no mês corrente e hoje no último dia, 1º lançamento só no próximo mês, mais de
  100 itens, isolamento (casal e outro membro não mudam nada; HTTP e MCP com RLS).

## Revisão 2026-12-01: receita recorrente prevista

**Por quê.** O ADR 0027 passou a aceitar receita recorrente de valor fixo **só pessoal** (salário
fixo). Uma receita que o Finanças vai lançar sozinho é tão previsível quanto uma despesa
recorrente: deixá-la de fora faria o fim do mês e o próximo mês parecerem piores do que serão (e
mostraria o aviso "nenhuma receita" com o salário garantido).

**Decisão.**

1. Cobranças de **receitas recorrentes pessoais ativas ainda não geradas** entram como **receita
   prevista** no mês corrente e no próximo, pela mesma agenda `forecastCharges` (respeita início,
   cancelamento, mês curto → último dia; a de hoje ainda não gerada entra amanhã na série, como as
   despesas). Somam em `incomeCents`, no resultado do mês e no fim do mês; na série `daily`,
   entram com sinal positivo. Só despesas continuam em `upcoming.recurring` / `next.recurring`.
2. **Campos novos** (os existentes mantêm nome e significado; com dados antigos os números não
   mudam):
   - `current.launchedIncomeCents` — receitas lançadas no mês inteiro (sem as recorrentes a cair);
     `incomeCents = launchedIncomeCents + upcoming.recurringIncome.totalCents`.
   - `current.upcoming.recurringIncome` — grupo `{ totalCents, count, items }` no mesmo formato de
     `upcoming.recurring`; `upcoming.incomeCents = futureIncome.totalCents +
recurringIncome.totalCents`.
   - `next.launchedIncomeCents` (= `next.income.totalCents`) e `next.recurringIncome`;
     `next.incomeCents = launchedIncomeCents + recurringIncome.totalCents`.
   - `current.income.totalCents` passa a ser igual a `launchedIncomeCents` (é a lista de
     lançadas; antes coincidia com `incomeCents` porque não havia receita recorrente).
   - No domínio, `pendingRecurringIncomeCents` (corrente e próximo) espelha o
     `pendingRecurringCents` das despesas.
3. `hasIncome` (e o aviso) considera também a receita recorrente prevista. Uma receita recorrente
   a cair basta para o status não ficar vazio (como um recorrente de despesa).
4. **MCP** (`get_balance_status`): "Ainda vai acontecer" ganha "receitas recorrentes ainda não
   lançadas" e o próximo mês ganha a linha "Receitas recorrentes do mês" quando houver.

**Não muda.** Só pessoal (receita recorrente nunca existe no casal), escopo + RLS, ponto de
partida (cobrança com data ≤ ponto de partida não conta), sem ciclo de pagamento nem fatura.
Sem migração além da `0016` do ADR 0027.
