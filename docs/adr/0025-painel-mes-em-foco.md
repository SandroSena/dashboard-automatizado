# 0025 — Painel "Mês em foco": série diária, ritmo do mês e blocos novos no layout

**Status:** Aceito · 2026-11-25 (opção A aprovada pelo usuário; decisões abaixo)

## Contexto

No primeiro mês de uso metade do painel ficava vazia ("aparece a partir do segundo mês") e o
KPI mostrava "+R$ X vs out/26" comparando com zero (`fase7-painel-primeiro-mes.pdf`, PDF de opções fora do repositório).
A opção A ("Mês em foco") põe o mês dia a dia no topo: régua do mês, Ritmo do mês, Dias do mês,
Destaques e Lançamentos recentes; no casal, os mesmos blocos só com despesas do casal.

Decisões do usuário: estimativa do fim do mês = **média simples por dia × dias do mês**; blocos
novos **entram no fim com selo "Novo"** para quem já personalizou; casal **completo**.

## Decisão

1. **`GET /api/dashboard/daily?context&householdId&month`** (caso de uso `GetDailyBreakdown`,
   uma consulta agrupada por `occurred_on, paid_by_user_id` no índice parcial do contexto):
   - mesma contagem do resumo: corrente **até hoje**, passado inteiro, futuro só o já lançado;
   - `days[]` (um por dia contado: entrou, saiu, acumulado, nº de lançamentos);
   - `weeks[]`: **semanas do calendário dentro do mês, de domingo a sábado** (a 1ª começa no
     dia 1, a última termina no fim do mês; 4 a 6 semanas), todas as do mês, com `status`
     `past|current|future` (a de hoje é `current`, contada até hoje);
   - `topDay` (dia com mais despesa, empate → o mais cedo, + a maior despesa daquele dia),
     `zeroExpenseDays`, `averageDailyExpenseCents` (gasto ÷ dias decorridos; `null` no futuro);
   - `projection` **só no mês corrente e a partir do dia 5 do mês** (dia do mês, não dia com
     lançamento — decisão do usuário; antes disso a média engana) e `projectionAvailableFrom`
     (`YYYY-MM-05` no corrente, `null` nos outros) para o front dizer "a estimativa aparece a
     partir do dia 5"; conta: `round(gasto até hoje × dias do mês ÷ dias decorridos)`,
     `method: 'daily-average'`, `basedOnDays`, `exceedsIncome` (`null` no casal). É estimativa:
     nunca entra em totais, KPIs ou manchete;
   - casal: `members[].weeks[].paidCents` (quem pagou por semana — "Quem pagou, semana a
     semana" no 1º mês). Pessoal = só do dono; casal = só despesas do casal ativo (404 fora do
     scope); acertos nunca entram.
2. **Resumo** (`GET /api/dashboard/summary`), campos novos (compatível):
   - `count`, `incomeCount`, `expenseCount` (também em `previous`);
   - `previous.hasTransactions`: o mês anterior **inteiro** (pela regra dele) tem lançamento no
     contexto? `false` = 1º mês → o front não mostra variação nem "Comparar com". `change` segue
     calculado como antes (nada removido);
   - `pace { spentShare, monthShare, elapsedDays, daysInMonth, status }`: `spentShare` =
     gasto ÷ recebido (`null` sem receita); `monthShare` = dias decorridos ÷ dias do mês
     (passado 1, futuro 0); `status = 'ahead'` quando `spentShare > monthShare + 0,05`
     (margem de 5 p.p., confirmada pelo usuário), `ok` caso contrário, `none` fora do mês
     corrente ou sem receita (casal sempre `none`).
3. **Layout** (ADR 0022, contrato `version: 1` inalterado): ids novos — pessoal `month-pace`,
   `month-days`, `highlights`, `recent-transactions`; casal `household-pace`, `household-days`,
   `household-highlights`. A régua não é bloco (cabeçalho); "Quem pagou, semana a semana" é o
   `paid-by-month` no 1º mês. Layout padrão em `DEFAULT_PERSONAL_LAYOUT` /
   `DEFAULT_HOUSEHOLD_LAYOUT` (`@repo/shared`, ordem da opção A; Fluxo de caixa e Maiores gastos
   ocultos no padrão pessoal — confirmado). Blocos do casal seguem só Metade/Inteira (ADR 0022
   inalterado, decisão do usuário).
   **Revisto em 2026-11-29** (aprovado pelo usuário): cada linha responde a uma pergunta —
   pessoal Resumo · Ritmo M + Para onde foi P · Orçamento M + Previsto P · Dias, Recentes e
   Gastos por banco P · Evolução M + Próximas parcelas P; casal Resumo · Ritmo + Por categoria ·
   Últimas despesas + Dias · Previsto + Acertos · Quem pagou (inteira). **Destaques** (pessoal e
   casal) passa a vir oculto: repetia a média por dia do Resumo, a estimativa do Ritmo e a 1ª
   categoria. Só muda o padrão (layouts salvos ficam como estão); ordem dos enums acompanha.
4. **Selo "Novo" sem migração**: `GET/PUT /api/dashboard/layout` devolvem `newWidgetIds` =
   ids do catálogo do contexto ausentes do layout **salvo** (`null` → `[]`). O front os põe no
   fim, visíveis, com o selo; salvar o painel (ou "dispensar" = salvar o layout normalizado)
   grava os ids e o selo some. Nenhuma coluna nova.
5. **Destaques**: maior gasto = `top-expenses?limit=1`; categoria que mais pesou =
   `spending-by-category` (1º item) — já existiam; estimativa e média por dia vêm do `daily`.
6. **MCP**: `get_summary` no mês corrente (a partir do dia 5) acrescenta a linha "Estimativa (não é total): …"
   e `structuredContent.estimate` (mesmo caso de uso `GetDailyBreakdown`); sem lançamento no mês
   anterior, não compara.

## Fora do escopo (relatado)

- "Comparar com média de 3 meses" (parâmetro `compare`): depois, como o PDF recomenda.
- Série diária do **consolidado** ("Com a minha parte do casal"): o PDF não pede para ritmo/dias.

## Consequências

- Uma consulta a mais por painel (o `daily`); o resumo faz no máximo uma consulta extra (só
  quando o intervalo comparável do mês anterior está vazio).
- Mudar a regra da estimativa ou a margem do ritmo é trocar uma função pura em
  `apps/api/src/domain/month-pace.ts` (testada).

## P4 — 2026-11-25 (pedido do parecer da fase 7; decisões do usuário)

1. **Variação da média por dia** (Destaques, pessoal e casal) — `GET /api/dashboard/daily`
   ganha `previousAverage` (compatível; nada removido):
   `{ month: 'YYYY-MM', averageDailyExpenseCents, changeRatio } | null`.
   - Base = **mês anterior inteiro**: total de despesas dele ÷ dias daquele mês (não o mesmo
     período, ao contrário do `change` do resumo). Centavos inteiros, arredondado meio para cima
     (`roundDiv`).
   - `changeRatio` = média atual ÷ média anterior − 1, calculada pelas somas exatas e
     arredondada a 3 casas (0,1 p.p.; `-0.048` = "−4,8%"). Mesma convenção de fração do
     `change.expenseRatio` do resumo (0.1 = +10%), por isso o nome não é "percent".
   - `null` quando: o mês selecionado é futuro (sem média atual); **o mês anterior foi o 1º
     mês de uso no contexto** — não há nenhum lançamento (receita ou despesa) do contexto com
     data antes do dia 1 do mês anterior (decisão do usuário, 2026-11-25: não comparar com mês
     possivelmente incompleto; a variação aparece a partir do **3º mês de uso**); o mês anterior
     não tem despesa no contexto (só receita conta como "nada com o que comparar"); ou a média
     anterior arredonda para R$ 0,00. No casal, "uso" = despesas do casal (acertos não contam);
     no pessoal, lançamentos do dono.
   - Seed (hoje = 24/11/2026): o pessoal do Sandro começa em setembro → novembro compara com
     outubro (27.581/dia, +34,7%) e outubro dá `null`; Laura e o casal começam em outubro →
     novembro dá `null`.
   - Pessoal = só do dono; casal = só despesas do casal ativo (acertos nunca entram); escopo
     sempre do `AccessScope` (+ RLS). Até duas consultas a mais, só quando há média atual:
     `dateRange` do contexto (min de `occurred_on`, índice parcial) e, se houver uso antes do
     mês anterior, `totals` dele. Regra pura em `compareDailyAverage` (`domain/month-pace.ts`).
2. **Régua no consolidado** ("Com a minha parte do casal") — `GET /api/dashboard/consolidated`
   ganha `pace` (mesmo `monthPaceSchema` do resumo e a mesma função `monthPace`: margem de
   5 p.p., `ok`/`ahead`/`none`), com gasto = despesas pessoais + a parte do usuário nos casais
   (50%, centavo ímpar com quem pagou — o mesmo `householdShares` do consolidado) e receita =
   receitas pessoais. Só do dono (o consolidado já é só da sessão). O front decide se mostra a
   régua com o consolidado (o parecer aprovou ocultar enquanto não houvesse o dado).
3. **MCP**: `get_summary` no mês corrente, a partir do dia 5 (mesmo corte da estimativa) e com
   comparação disponível (mesmas regras de `null`, inclusive o 1º mês de uso), acrescenta "Média por dia: R$ X · em outubro/2026 (mês inteiro) foi
   R$ Y: -4,8%." e `structuredContent.average_change { month,
previous_average_daily_expense_cents, change_ratio }` (mesmo caso de uso `GetDailyBreakdown`).
