# 0024 — Parcelas e meses futuros: painel, saldo do acerto até hoje e saída do casal

**Status:** Aceito · 2026-11-25 (decisões do usuário)

## Contexto

Parcelamentos geram N lançamentos mensais com data futura (ADR 0011, escopo v1). Até aqui o
painel só ia para trás, a API não dizia se um mês era futuro e o saldo do acerto do casal somava
**todas** as despesas do casal pelo `created_at`, inclusive parcelas que ainda não venceram (uma
geladeira em 10x entrava inteira no saldo no dia da compra). Sair do casal só olhava o saldo.

## Decisão

1. **Mês futuro no painel**: os resumos aceitam qualquer mês; num mês futuro os totais são
   **todos os lançamentos já registrados** nele (parcelas e avulsos com data futura). Toda
   resposta com mês traz `monthStatus: 'past' | 'current' | 'future'` (as séries e o
   `byMonth` de gastos por pessoa, por ponto). O front esconde/rotula taxa de poupança e
   variação no futuro. Passado e corrente não mudam (corrente = até hoje). Numa série ou
   intervalo que atravessa o mês corrente e chega ao futuro, o corrente continua contado só
   até hoje (`Period.counted`).
2. **Seletor**: `GET /api/dashboard/month-range` devolve primeiro/último mês com lançamento
   visível no contexto (`all`/`personal`/`household`, AccessScope + RLS) e
   `maxSelectableMonth` = maior entre o corrente e o último, **limitado a 24 meses à frente**.
3. **Saldo do acerto conta só despesas com data ≤ hoje** (São Paulo, `Clock`), parcelas ou
   avulsas. Acertos também só contam com data ≤ hoje (revisão 2026-11-30, abaixo). Vale em todo lugar que usa o saldo
   (`GET …/balance`, sair do casal, MCP `get_household_balance`; excluir conta exige sair).
4. **Sair do casal** é bloqueado enquanto houver despesa do casal com data futura:
   409 `household_has_future_expenses` com `meta` (contagens, total, última data e até 10
   compras pendentes). Checado antes do saldo — acertar não resolveria. A regra fica no caso de
   uso `LeaveHousehold` (como a do saldo); `app.leave_household()` não muda (sem migração).
5. **Compra inteira** (`GET /api/transactions/installments/:groupId`): total = soma das
   parcelas que existem; "já passou" inclui a de hoje; "falta pagar" = data > hoje;
   `missingNumbers` lista parcelas excluídas; `paidByUserId` por parcela no casal.
6. **Filtro** `installments=only` em `GET /api/transactions` (com mês → as parcelas daquele mês;
   sem período → todas). Sem índice novo: o plano usa o índice único
   `(installment_group_id, installment_number)` ou o `(owner_id, occurred_on desc)`.

7. **Leituras agregadas para o front** (sem requisição por compra):
   - `GET /api/dashboard/upcoming-installments`: cada item traz `groupId`.
   - `GET /api/transactions/installment-purchases` (`context`/`householdId`/`from`/`to`/
     `categoryId`/`type`/`paymentMethod`/`q`/`cursor`/`limit` ≤ 100, padrão 20): uma linha por compra, com as
     regras do item 5 (`paidCount`, `firstDate`/`lastDate`, `periodItems`, `next`). Com período,
     só compras com parcela nele, ordenadas pela (última) parcela do período; sem período, pela
     parcela de referência (menor número). `categoryId`/`type`/`paymentMethod`/`q` valem para a referência.
     `purchaseCount` e `remainingCentsTotal` (falta pagar das compras de **despesa**) cobrem
     **todas** as páginas. Cursor opaco no mesmo formato do de lançamentos (data|grupo). A
     consulta agrupa por `installment_group_id` no banco (scope + RLS); sem índice novo.
   - `GET /api/search`: campo novo `results` por grupo (parcelas da mesma compra = 1 resultado,
     com `purchase`: total, nº de parcelas, encontradas, próxima, `firstDate`/`lastDate`) +
     `resultTotal`; `items`/`total`
     continuam iguais (compatível). O representante é a parcela encontrada mais recente até
     hoje (ou a próxima, se todas futuras).
   - MCP: `list_transactions.installments_only` e a tool `get_installment_purchase` (por `id`
     de parcela, `group_id` ou `search`; ambíguo → lista para perguntar), só leitura, mesmo caso
     de uso `GetInstallmentPurchase`. 15 tools.

## Consequências

- Saldo do seed não muda (não há despesas do casal com data futura nos dados de exemplo:
  Laura deve R$ 612,35 antes e depois).
- Uma compra parcelada do casal impede sair até a última parcela passar (ou até as parcelas
  futuras serem excluídas). O saldo "anda" sozinho a cada vencimento.
- Reverter = voltar o filtro `occurred_on <= hoje` de `balanceTotals` e a checagem do
  `LeaveHousehold`; não há mudança de schema.

## Revisão 2026-11-30 — acertos com data futura

Antes, acertos não tinham filtro de data: um acerto registrado hoje com data futura (ex.: "vou
pagar no dia do salário") zerava o saldo na hora e liberava sair do casal antes de o dinheiro
ser pago. Decisão do usuário (achado da auditoria ponytail): **acerto com `settled_on` depois de
hoje só entra no saldo quando a data chegar**, igual às despesas. Continua aparecendo na lista
de acertos. Sem migração: só o filtro `settled_on <= hoje` em `balanceTotals`. Reverter = tirar
esse filtro.
