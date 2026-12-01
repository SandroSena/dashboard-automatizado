# 0027 — Gastos recorrentes (despesa de valor fixo lançada todo mês)

**Status:** Aceito · 2026-11-29 (decisões do usuário; complementa 0006, 0011, 0019, 0023 e 0024) ·
**revisado** em 2026-12-01: aceita também **receita de valor fixo só pessoal** (última seção)

## Contexto

Aluguel, condomínio, Netflix e academia se repetem todo mês com o mesmo valor e hoje são lançados
à mão. O usuário decidiu: recorrente é **só despesa de valor fixo** (receitas e contas variáveis —
luz, água, gás, salário PJ — ficam de fora; o Claude pergunta se o valor é sempre o mesmo); gera o
lançamento no dia (mês curto → último dia) sem nunca duplicar; mudar o valor vale a partir do
próximo lançamento ainda não gerado (inclusive o deste mês); cancelar para os futuros e mantém os
gerados; sem preencher meses passados; no casal, `paid_by` = sempre quem criou e qualquer membro
ativo edita/cancela; sair do casal cancela os do casal; cancelado é definitivo (sem reativar).

## Decisão

1. **Tabela `recurring_expenses`** (migração `0013_recurring_expenses`): exatamente um de
   `owner_id`/`household_id` (CHECK); `type` fixo `'expense'` (CHECK) que também ancora a FK
   composta para uma categoria **de despesa do mesmo contexto**; banco obrigatório no pessoal e
   proibido no casal (CHECK `(household_id is null) = (bank is not null)`); no casal, quem criou é
   membro (FK composta para `household_members`); `day_of_month` 1–31; `starts_on` (como o
   usuário informou), `created_on` ("hoje" de São Paulo, pelo `Clock`), `next_charge_on`,
   `last_charged_on`, `generated_count`, `canceled_at`. RLS **enable + force** no padrão da 0001
   (pessoal só o dono; casal só membros ativos via `app.user_household_ids()`) e INSERT só em nome
   próprio. Índices: `(created_by_user_id, next_charge_on) where canceled_at is null` (rotina),
   por contexto (listagem) e por categoria (excluir categoria).
2. **Idempotência — cursor + unicidade**. `next_charge_on` é a próxima cobrança **ainda não
   gerada**. Gerar = `SELECT … FOR UPDATE` do recorrente, inserir os lançamentos vencidos (≤ hoje)
   e avançar o cursor, na mesma transação. Duas execuções em paralelo serializam no lock e a
   segunda já vê o cursor avançado. Segunda barreira: `transactions.recurring_id` (FK `ON DELETE
SET NULL`) + `recurring_month` (1º dia do mês da cobrança, nunca reescrito pelo `UPDATE` de
   lançamento) com `UNIQUE(recurring_id, recurring_month)` e `ON CONFLICT DO NOTHING`. O cursor —
   e não a existência do lançamento — é a memória: **apagar ou mudar a data** de um gerado nunca o
   faz voltar. Escolhido em vez de uma tabela de ocorrências porque o cursor já guarda o que
   precisa (e uma tabela a mais com RLS seria só mais superfície).
3. **Sem retroativo**: 1ª cobrança = primeira data de cobrança ≥ max(`starts_on`, `created_on`).
   **Se for hoje, o lançamento sai já na criação** (mesma transação) — esperar a rotina do dia
   seguinte deixaria o gasto de hoje fora do painel. Catch-up: se a rotina falhar dias/meses, a
   próxima gera tudo o que venceu desde o cursor (até 120 por execução).
4. **Alterações** valem do cursor em diante; gerados nunca mudam. Trocar o dia recalcula a
   cobrança do mês do cursor (que nunca foi cobrado) — nunca cobra um mês 2× nem volta antes do
   início; se o novo dia já passou nesse mês, a cobrança sai na hora. `starts_on` só muda antes
   do 1º lançamento. Cancelado → 409 `recurring_canceled`. No casal, o lançamento gerado é
   registrado (`created_by`) por quem disparou a geração (a política de INSERT exige) e pago
   (`paid_by`) por quem criou o recorrente.
5. **Rotina diária na mesma função agendada da limpeza** (`api/cleanup`, `schedules.cleanup-expired`,
   06:00 São Paulo — ADR 0023), em vez de um schedule novo: Schedules é beta e o deploy falha se
   algo na configuração estiver errado; outra função/agendamento dobraria esse risco sem ganho
   (mesmo horário serve). O nome do agendamento ficou, de propósito. As etapas (limpeza,
   recorrentes) rodam **independentes** — uma falha não impede a outra — e qualquer falha vira
   500 no painel; ambas são idempotentes, então o reenvio é seguro. `pnpm db:cleanup` roda as duas.
6. **Sem SECURITY DEFINER**: a rotina (`GenerateRecurringCharges`) lista os ids dos usuários não
   excluídos (`users` não tem RLS; só ids saem) e, para cada um, resolve o `AccessScope` pelo banco
   e gera **no scope dele, com RLS valendo**, um recorrente por transação (falha isolada). Uma
   função `SECURITY DEFINER` não ajudaria: o FORCE vale também para o dono, e desligá-lo dentro
   da função seria pior que iterar usuários (poucos, cadastro fechado). Exceção consciente à regra
   "todo caso de uso recebe `AccessScope`", como a limpeza.
7. **Sair do casal** (`LeaveHousehold`) cancela todos os recorrentes ativos do casal antes de
   `app.leave_household()` (depois o RLS já não deixaria). Sem mudança na função SQL nem na regra
   de despesas futuras (recorrente nunca gera data futura). **Excluir conta** apaga os pessoais.
8. **Categoria**: em uso por recorrente (ativo ou cancelado — a FK impede) não pode ser excluída
   (409 `category_has_recurring`). **Arquivar** é permitido e o recorrente continua gerando nela,
   como os lançamentos antigos continuam numa categoria arquivada; para trocar, edite o recorrente.
9. **API** (`/api/recurring`, sessão ou token; escrita exige `write`): `GET` (lista,
   `context=all|personal|household`, `status=active|canceled|all`), `POST` (201, com `generated`),
   `GET/PATCH /:id`, `POST /:id/cancel` (ação, não `DELETE`: o registro continua como
   "cancelado"). DTO com `nextOccurrenceOn`, `nextOccurrences` (3 próximas datas, calculadas no
   servidor), `lastOccurrenceOn` e `generatedCount` — a UI não calcula datas. `TransactionDto`
   ganhou `recurringId`. Receita → 400 "Recorrente é só para despesa de valor fixo".
10. **MCP**: `add_recurring`, `list_recurring`, `update_recurring`, `cancel_recurring` (19 tools),
    pelos mesmos casos de uso; descrições proíbem receita/valor variável; `list_transactions` e
    `search_transactions` marcam "recorrente". `list_recurring` também traz o total por mês e,
    com `context=household`, "sua metade" (do `summary` da API — o modelo não recalcula).
11. **Resumo da lista** (`GET /api/recurring` → `summary`, adicionado em 2026-11-29 a pedido do
    front, que não pode calcular dinheiro): `monthlyTotalCents` = Σ valor dos **ativos que já
    começaram** (`starts_on` ≤ hoje, São Paulo) entre os itens da lista — cancelados e futuros
    ficam fora mesmo com `status=all`; `yourShareCents` só com `context=household` (`null` em
    `personal`/`all`, onde misturaria pessoal com casal) e é somado **recorrente a recorrente**
    pela regra 50/50 do ADR 0011 (`Money.splitHalf`): quem criou é o `paid_by` dos gerados e arca
    com o centavo ímpar; o outro deve `floor(valor/2)`. Não é `floor(total/2)`: com dois ímpares
    pagos por pessoas diferentes cada uma fica com o seu centavo — o mesmo que os lançamentos
    gerados vão somar no saldo. Ex.: 89,75 criado pelo Sandro → Sandro 44,88, Laura 44,87.
    Domínio: `summarizeRecurring`.
12. **Prévia** (`POST /api/recurring/preview`, sessão ou token `write`; sem gravar nada, sem rate
    limit): aceita o corpo da criação (só `dayOfMonth`/`startsOn` são validados; o resto é
    ignorado) ou `recurringId` + campos do PATCH (omitidos = os atuais) →
    `{ firstOccurrenceOn, nextOccurrences: [3], generatesOnSave }`. Usa as **mesmas funções do
    domínio** que salvar (`firstChargeForNew` = agenda do `create`; `RecurringExpense.reschedule`
    = agenda do `revise`; `chargesFrom` = próximas datas), então prévia e resultado nunca
    divergem. `generatesOnSave` = a 1ª cobrança é ≤ hoje (sai na hora ao salvar; na edição pode
    ser um dia já passado do mês ainda não cobrado). Recorrente fora do escopo → 404, cancelado →
    409 `recurring_canceled`, `startsOn` depois do 1º lançamento → 422.
13. **Seed**: "Seguro residencial" (casal, R$ 89,75, dia 20, criado pelo Sandro, 1ª cobrança em
    20/12/2026) para a lista do casal não vir vazia em dev; como os outros do seed, não gera nada
    em novembro (números de nov/26 inalterados).
14. **Previsto do mês** (`GET /api/dashboard/recurring-forecast?context=personal|household&householdId=&month=&consolidated=`,
    pedido em 2026-11-29; revê o "nada no painel no v1"): lista as cobranças de recorrentes
    **ativos** que a rotina **ainda vai criar** no mês e dois totais — "Ainda vai cair"
    (`forecastCents`) e "Fim do mês com os recorrentes" (`projectedTotalCents` =
    `spentSoFarCents` + previsto). Agenda = a da geração (`RecurringExpense.chargeInMonth`: o
    cursor `next_charge_on` e, depois dele, `chargeDateIn` mês a mês; domínio `forecastCharges`),
    testado contra o que a rotina gera. Mês corrente: só o ainda não gerado (inclusive a cobrança
    de hoje antes das 06:00; um vencido não gerado por falha da rotina também conta, porque o
    catch-up vai lançá-lo); futuro (até 24 meses, o limite do seletor): todas as do mês, com início
    e cancelamento respeitados e mês curto → último dia; passado: nada (fim = gasto real).
    `spentSoFarCents` usa as **mesmas consultas** do painel: pessoal = `totals` (só pessoais);
    casal = `totals` do casal e, em `yourShare`, a parte de quem vê por `householdShares` (centavo
    ímpar com quem pagou); `consolidated=true` (só pessoal, o modo "Com a minha parte do casal") =
    pessoais + parte dos casais ativos, igual ao `dashboard/consolidated`, e os recorrentes do
    casal entram pela parte de quem vê (`RecurringExpense.shareOf`, `Money.splitHalf`, quem criou
    arca com o centavo). O previsto **nunca** entra em outro total, gráfico, saldo ou orçamento.
    Sem tool MCP nova (o `get_summary` não mudou).

## Consequências

- `0013` precisa estar aplicada antes do deploy (`pnpm db:migrate:prod`); sem ela a etapa de
  recorrentes falha (500 no painel) e a limpeza segue normal.
- A rotina abre 1 + N transações por usuário com recorrente vencido por dia — trivial no volume do
  projeto; se crescer, trocar a lista de usuários por uma consulta de "quem tem vencido".
- Recorrente do casal sobrevive à saída de um membro só como histórico (cancelado); quem ficou
  cria outro se quiser.
- Reverter = `pnpm db:rollback` da 0013 (lançamentos gerados viram comuns) e remover a etapa da
  rotina diária.

## Revisão 2026-11-29: "Ainda vai cair" com os lançados de data futura e a conta completa

Decidido com o usuário (design aprovado em `opcoes-previsto-detalhes.pdf`, fora do repositório).

- **Correção**: no mês em andamento, uma despesa **já lançada com data depois de hoje** dentro do
  mês (parcela do dia 20 vista no dia 10, avulsa agendada) ficava fora de "Gasto até agora"
  (1º..hoje) e de "Ainda vai cair" (só recorrentes) — o "Fim do mês com os recorrentes" saía menor.
  Agora "Ainda vai cair" (`forecastCents`) = `recurringCents` (recorrentes não gerados, como antes)
  \+ `scheduledCents` (despesas lançadas de amanhã ao fim do mês; **receitas nunca** — salário
  futuro não entra; no último dia do mês, 0). `projectedTotalCents = spentSoFarCents +
forecastCents`. Mês futuro: o "Já lançado" (`spentSoFarCents`) já conta tudo lançado no mês, então
  `scheduledCents = 0` e "Ainda vai cair" = recorrentes; mês passado: como antes (tudo 0, fim =
  gasto real). Casal: `yourShare` tem os mesmos cinco campos pela parte de quem vê
  (`householdShares`, centavo ímpar com quem pagou); consolidado: pessoais inteiros + casal pela
  parte de quem vê. É a mesma regra que o Status financeiro (ADR 0028) já usava para o "previsto"
  do mês corrente; o Status tem consultas próprias e não mudou.
- **Conta completa** num endpoint irmão, `GET /api/dashboard/recurring-forecast/details` (mesma
  query), em vez de engordar o `recurring-forecast`: o bloco carrega em toda visita ao painel (e
  nos dois contextos), enquanto o painel de detalhes abre poucas vezes; mandar até 1.500 linhas a
  cada carga seria custo sem uso. Os dois usam o mesmo cálculo (`computeRecurringForecast`), e o
  `details` o roda **na mesma transação** das listas — totais e linhas sempre batem.
  Traz os totais do topo + `spent` (despesas que compõem o gasto), `scheduled` (lançadas com data
  futura no mês) e `recurring` (cobranças não geradas), cada uma com `count`/`totalCents`/
  `yourShareCents` (só casal) **exatos** e até 500 linhas por data (`truncated` se passar; o corte
  guarda as mais recentes, como a listagem). Linha de despesa = o `TransactionDto` (categoria,
  banco, forma de pagamento, `paidByUserId`, `installment`, `recurringId`) + `yourShareCents`.
- Privacidade: só o contexto pedido do scope (pessoal = só os do dono; casal = só despesas do casal
  ativo, fora do scope → 404; consolidado = pessoais do dono + casais ativos dele). RLS segue como
  2ª camada; testes de isolamento HTTP (sessão e token) em `test/integration/recurring-forecast.test.ts`.
- Sem migração (consultas existentes: `totals`, `householdShares`, `transactions.list`). Sem tool
  MCP afetada (nenhuma usa o previsto; `get_summary`/`list_recurring` seguem iguais).

## Revisão 2026-12-01: receita recorrente pessoal

**Por quê (usuário).** Quem tem salário fixo (CLT, pró-labore fixo) lançava a mesma receita à
mão todo mês, e o Status financeiro (ADR 0028) mostrava o aviso "nenhuma receita lançada" no
próximo mês mesmo com o salário garantido. Decisão de 2026-12-01: recorrente passa a aceitar
também **receita de valor fixo, só no pessoal**. O casal continua **só despesa** (ADR 0011) e
valor variável continua fora (despesa ou receita: luz, água, gás, salário variável, PJ/freela).

**Decisão.**

1. **Migração `0016_recurring_income`** (sem renomear a tabela `recurring_expenses`):
   `recurring_expenses_type_chk` passa a `type in ('expense','income')` e entra
   `recurring_expenses_household_expense_chk` = `household_id is null or type = 'expense'`. As FKs
   compostas da 0013 (`category_id`, `owner_id|household_id`, `type`) → `categories(id,
owner_id|household_id, kind)` já garantem que receita recorrente só usa **categoria de receita
   do mesmo dono**. Sem índice novo (as consultas são as mesmas). **Down seguro**: falha
   (`RAISE EXCEPTION`, nada apagado) se existir alguma receita recorrente — apagar em silêncio
   perderia dados e convertê-las em despesa lançaria despesa errada todo mês; para reverter,
   remover as receitas recorrentes conscientemente antes.
2. **Domínio**: `RecurringExpense.type` (`expense`|`income`), **imutável** (PATCH com outro tipo →
   422 "O tipo do recorrente … não muda depois de criado"); categoria do mesmo tipo (422);
   receita no casal → `ValidationError` (na API, o Zod responde antes com 400 "No casal,
   recorrente é só despesa…"). O lançamento gerado usa o tipo do recorrente. Agenda, geração
   diária, idempotência (cursor + UNIQUE), sem retroativo, mudança "do próximo não gerado" e
   cancelamento: iguais para os dois tipos.
3. **API**: `type` no `POST /api/recurring` (opcional, padrão `expense` — compatível com clientes
   antigos) e no `RecurringDto`; `PATCH` aceita `type` só para conferência. `summary` da lista:
   `monthlyTotalCents` soma **só despesas**; novo `monthlyIncomeCents` (receitas ativas já
   iniciadas; no casal sempre 0); `yourShareCents` segue só despesas do casal.
4. **Previsto do mês** (painel, `recurring-forecast` e `details`): **só despesas** — receitas
   recorrentes ficam fora (o bloco responde "quanto vou gastar").
5. **Status financeiro**: receitas recorrentes pessoais ativas ainda não geradas entram como
   **receita prevista** no mês corrente e no próximo (mesma agenda `forecastCharges`) — ver a
   revisão 2026-12-01 do ADR 0028.
6. **MCP**: `add_recurring` aceita `type` (`expense` padrão | `income`, só pessoal — receita no
   casal é recusada antes do backend); `update_recurring` não tem `type` e resolve a categoria
   pelo tipo do recorrente; `list_recurring` marca "Receita" na linha e traz o total mensal das
   receitas em linha própria. Descrições e instruções do servidor: recorrente = valor **fixo**
   todo mês (despesa: aluguel, Netflix; receita pessoal: salário fixo), nunca valor variável — na
   dúvida, perguntar se o valor é sempre o mesmo.

**Não muda.** Seed (nenhum exemplo de receita recorrente; os números de nov/2026 seguem iguais),
RLS e políticas, rotina diária, casal (só despesa, `paid_by` = quem criou), categoria em uso
(409 `category_has_recurring`).

**Consequências.** `0016` precisa estar aplicada antes do deploy (`pnpm db:migrate:prod`): sem
ela, criar receita recorrente pessoal falha no CHECK antigo (500). Testes: domínio (receita
pessoal ok, casal recusado, categoria de outro tipo, tipo imutável, geração cria receita),
resumo, previsto ignora receita, status com receita prevista, MCP e integração (CHECK do banco,
FK de categoria, isolamento por sessão, token, MCP e RLS).
