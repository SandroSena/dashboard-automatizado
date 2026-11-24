# Parecer de design — Fases 3 e 4 (front)

**Status: Ajustes necessários** — 7 bloqueantes. Os mais importantes são de dataviz (dados
honestos e cores de categoria), um gráfico que não aparece no mobile, a frase-resposta do
consolidado e a clareza da tela /autorizar.

Revisado por: designer-ux-ui · 24/11/2026 · branch `feat/fases-3-4` · referências: PDF v2,
`design-system-v0.md` §11–16, `tokens.md`, skill `dataviz-financeiro`.

Material: 66 screenshots em `docs/design/review/fase-3/` e o código em `apps/web/src/features/*`,
`components/ui`, `components/charts`. Busca por cor, sombra ou ms literal: limpa.

## O que está muito bom

- **Fidelidade à v2**: Visão geral com dados reais idêntica ao mock (manchete + frase-resposta,
  KPIs entre fios, grade 4/5/3, régua nos blocos, "ver tabela" em todos os gráficos). Escuro por
  tom correto em todas as telas.
- **Espaço do casal**: "Laura deve R$ 612,35 para você" e, do outro lado, "Você deve R$ 612,35
  para Sandro", tudo do ponto de vista de quem vê. KPIs com a bolinha da cor do membro, membros e
  ex-membro, aviso de privacidade.
- **Sair do casal**: diálogo claro ("Antes, acertem as contas" + atalho "Registrar acerto de
  R$ 612,35").
- **/lancamentos**: lista agrupada por dia, valores tabulares à direita, receita com `+`,
  filtros rotulados, "Isso é tudo com esses filtros." no fim.
- **/orcamentos**: frase-resumo ("R$ 3.329,03 gastos de R$ 3.600,00…"), barras com estado e
  separação Com/Sem orçamento.
- **/preferencias/claude**: passo a passo claro, campos de copiar, aviso "Nunca cole o token…".
- **/autorizar**: estrutura excelente — quem pede ("Nome informado pelo aplicativo" + destino da
  resposta), o que poderá fazer, escrita como opção separada, aviso de programa local (loopback),
  como desconectar e "Entrando como Sandro… Não é você? Sair".
- **Lançar** (diálogo/folha): segmentados Pessoal|Casal e Despesa|Receita, "R$" como prefixo,
  dica de parcelas clara.

## Bloqueantes (frontend-engineer, salvo indicação)

1. **"Quem pagou, mês a mês" sem barras no mobile 360** (claro e escuro:
   `espaco-do-casal-mobile-360-*.png`, `espaco-do-casal-laura-mobile-360-*.png`). Eixos e legenda
   aparecem, as barras não (nem nov/26). Investigar `components/charts/member-charts.tsx:45-62`
   (altura ou largura do `ResponsiveContainer` / `BarChart` no layout empilhado). Critério: em 360px
   as barras de out e nov aparecem.
2. **Meses sem dados desenhados como zero.** Evolução mensal e Fluxo de caixa mostram R$ 0 de
   dez/25 a set/26 (`visao-geral-*`); "Quem pagou" mostra jun–set vazios, antes de o casal existir.
   Isso diz "você gastou zero", quando o certo é "não havia conta". Regra (`design-system-v0.md`
   §16): começar no primeiro mês com lançamento (ou na criação do casal); com menos de 2 meses,
   estado "A evolução aparece a partir do segundo mês". Arquivos:
   `components/charts/evolution-chart.tsx`, `cash-flow-chart.tsx`, `member-charts.tsx` (ou o
   recorte dos dados em `features/overview` e `features/couple`).
3. **Cores de categoria repetidas no mesmo gráfico ou lista.** No consolidado, Moradia e "Contas
   da casa" são o mesmo azul (`visao-geral-consolidado-*`). Em Orçamentos › Sem orçamento,
   Contas da casa/Moradia, Pets/Transporte, Presentes/Lazer e Viagem/Saúde colidem. Em
   Lançamentos, Salário = Moradia e Freelance ≈ Mercado. Regra nova (§16) e token novo
   `--color-chart-other`:
   - num mesmo gráfico ou lista, a categoria que repetiria cor é desenhada **vazada** (barra só
     com contorno 1,5px em `chart-other`; bolinha vazada);
   - categorias de receita usam bolinha `positive`.
     Onde: `components/charts/category-bars.tsx`, lista de orçamentos, linhas de lançamentos, dots da
     busca (`search-field.tsx:279`). **Depois (backend):** seed dá cor só às 8 categorias de despesa
     principais; as outras nascem sem cor (o schema hoje exige 1–8, `packages/shared/src/categories.ts:6`).
4. **Consolidado: a frase-resposta não acompanha os KPIs.** Ligado o "Com a minha parte do
   casal", os KPIs dizem "Saldo com o casal R$ 2.791,78", mas a manchete continua "Você guardou
   R$ 3.566,53 — 28,6%" (`features/overview/lib/headline.tsx:58`). Ligado, usar **"Com a sua
   parte do casal, sobraram R$ 2.791,78 — 22,4% do que você recebeu."** (percentual recalculado),
   com o mesmo aviso de orçamento.
5. **/autorizar afirma "Claude" mesmo quando o cliente não se identificou.** Em
   `autorizar-programa-local-desktop-claro.png` o cliente é "Um aplicativo", mas o título diz
   "Conectar o Claude ao Finanças" (`features/authorize/components/consent-screen.tsx:190`) e a nota
   diz "O Claude vê só…" (`:140`). Num consentimento, isso é o que mais importa. Ajustes:
   - título **"Conectar <nome do cliente> ao Finanças"** ("Conectar um aplicativo ao Finanças" se
     não houver nome); nota **"<Nome> vê só o que você vê no painel…"** / "Este aplicativo vê…";
     `documentTitle` (`:248`) idem;
   - deixar explícito o que **não** vê, como item com ✕ na lista: **"Não vê os lançamentos
     pessoais de <parceiro(a)>"** (só quando houver casal; sem casal, omitir);
   - nomes de permissão iguais em /autorizar e em Tokens (`claude-tokens-page.tsx:264-270`):
     **"Só consultar"** — "Ver lançamentos, categorias, orçamentos e resumos." / **"Consultar e
     lançar"** — "Também lançar, alterar e excluir lançamentos, definir orçamentos e registrar
     acertos." No checkbox de /autorizar: "Permitir também lançar e alterar";
   - escrita **marcada por padrão só quando o cliente se identificou** (ex.: claude.ai);
     **desmarcada** para "Um aplicativo" e para programa local (`authorize-page.tsx:27`).
6. **Listas do casal quebram no mobile 360.** Em Acertos, "Laura → / você" quebra e "Acerto
   de outub…" trunca. Em Últimas despesas, a categoria trunca ("Conta…") e a bolinha do membro
   vira um traço achatado (`features/couple/components/couple-space.tsx:768`: falta `shrink-0`; o
   mesmo vale para `:454`). Abaixo de 640px, empilhar: linha 1 descrição + valor; linha 2 data ·
   quem pagou · categoria (pode quebrar, sem truncar).
7. **"Sair do casal" ativo com saldo pendente** (`sair-do-casal-bloqueado-*`). O texto diz "Só dá
   para sair com o saldo zerado", mas o botão vermelho continua habilitado. Desabilitar (com
   `aria-disabled` e o motivo associado por `aria-describedby`) enquanto o saldo ≠ 0; a ação
   primária do diálogo passa a ser "Registrar acerto de R$ 612,35".

## Pode ficar para depois

8. **Rótulos truncados**: "Restaurantes e d…" / "Restaurant…" em Para onde foi o dinheiro,
   Orçamento x realizado (coluna de 3) e casal › Por categoria. Permitir 2 linhas no rótulo (ou
   coluna de rótulo ≥ 160px em `wide`) e `title` com o nome completo.
9. Lançamentos: o selo "3/10" repete o "(3/10)" da descrição; manter só o selo.
10. Orçamentos › Sem orçamento: remover o texto "sem orçamento" de cada linha (o título da seção
    já diz isso) e deixar só "Definir".
11. `members-panel.tsx:191`: espaço duplo em "Registrar acerto de R$ 612,35".
12. Diálogo Lançar no escuro: os campos ficam mais escuros que o diálogo (overlay). Usar fundo do
    próprio overlay com `border-input`, sem preenchimento mais escuro.
13. Ícones de lixeira (acertos, orçamentos): confirmar que todos passam pelo `ConfirmDialog` e têm
    `aria-label` com o item ("Excluir acerto de 31 out, R$ 100,00").
14. Evolução: com o bloqueante 2 resolvido, conferir o eixo Y (hoje "R$ 13,5 mil", passo de 4,5);
    preferir passos redondos (R$ 5 mil).

## Decisões pedidas

- **Casal: empilhadas × agrupadas** → **as duas, cada uma no seu lugar.** "Por categoria" em
  **barras empilhadas por pessoa** (pergunta: parte do total; ordenadas pelo total, como na v2).
  "Quem pagou, mês a mês" em **agrupadas** (pergunta: comparar as duas pessoas no tempo). Nas duas,
  "ver tabela" com o valor de cada pessoa.
- **Interruptor do consolidado** → **aprovado onde está** (lateral da manchete, sob o seletor de
  mês): é um filtro da página inteira, como o período. Condição: bloqueante 4 (tudo muda junto).
- **Parcelas futuras no topo** → **sim, mas numa seção própria "Próximas parcelas", recolhida por
  padrão** com contagem e soma ("4 parcelas · R$ 938,70"). O histórico vem logo abaixo, do mais
  recente ao mais antigo, começando hoje. Misturar futuras com o histórico confunde "o que já
  aconteceu".

## Checklist

| Critério                                      | Resultado                                                              |
| --------------------------------------------- | ---------------------------------------------------------------------- |
| Só tokens (cor/sombra/ms)                     | ✅                                                                     |
| Hierarquia editorial da v2                    | ✅                                                                     |
| Contraste AA / 1.4.11                         | ✅ (tokens testados; `chart-other` incluído)                           |
| Foco e teclado                                | ✅ (diálogos e folhas com foco preso; segmentados e rádios navegáveis) |
| Alvos ≥ 24px                                  | ✅                                                                     |
| Mobile 360                                    | ❌ bloqueantes 1 e 6                                                   |
| Escuro por tom                                | ✅ (item 12 depois)                                                    |
| Dataviz (cor estável, membro, legenda/tabela) | ❌ bloqueantes 2 e 3                                                   |
| Copy pt-BR neutra                             | ✅ (bloqueantes 4 e 5 são de clareza)                                  |
| Privacidade (/autorizar, casal)               | ⚠️ bloqueante 5                                                        |

Tokens e docs alterados nesta revisão: `--color-chart-other` (`packages/tokens`, 105 testes
verdes), `tokens.md` (regra de categoria sem cor própria) e `design-system-v0.md` §16.

## Conferência final (24/11/2026)

**Status: Aprovado.** As Fases 3 e 4 (front) estão prontas do ponto de vista de design.

Conferido nas capturas regeradas e no código. `pnpm check` verde (web 257), E2E 8/8 (informado pelo
frontend).

| Bloqueante                 | Situação                                                                                                                                                                                                                                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1 · "Quem pagou" no 360    | ✅ barras visíveis (out e nov) no claro e no escuro (`espaco-do-casal-mobile-360-*`)                                                                                                                                                                                           |
| 2 · Meses sem dados        | ✅ séries começam no 1º mês com dados (set/26), "Últimos 3 meses", ticks redondos (R$ 5/10/15 mil); estado "a partir do segundo mês"                                                                                                                                           |
| 3 · Cores de categoria     | ✅ `lib/category-marks.ts`: a primeira categoria a usar a cor fica com ela, a repetida fica **vazada** em `chart-other` ("Contas da casa" no consolidado) e receita em `positive`                                                                                              |
| 4 · Frase do consolidado   | ✅ "Com a sua parte do casal, sobraram **R$ 2.791,78 — 22,4%** do que você recebeu."                                                                                                                                                                                           |
| 5 · /autorizar             | ✅ título e nota com o nome do cliente ("Conectar Claude ao Finanças", "Claude vê só…"), item ✕ "Não vê os lançamentos pessoais de Laura", "Permissão escolhida: Consultar e lançar", rótulos unificados em `lib/labels.ts`, escrita desmarcada para cliente sem nome/loopback |
| 6 · Listas do casal no 360 | ✅ empilhadas (data · quem pagou · categoria na 2ª linha), bolinha redonda (`shrink-0`)                                                                                                                                                                                        |
| 7 · Sair do casal          | ✅ desabilitado com o motivo ao lado ("Para sair, o saldo precisa estar zerado. Laura deve R$ 612,35 para você.") e "Registrar acerto de R$ 612,35"                                                                                                                            |
| Itens 8–14                 | ✅ rótulos em 2 linhas ("Restaurantes e / delivery"), sem "sem orçamento" repetido, espaço duplo corrigido, eixos redondos                                                                                                                                                     |

Decisões aplicadas: agrupadas no mês a mês; empilhadas por categoria com 2px de vão; consolidado
ao lado da manchete; "Próximas parcelas" recolhida com contagem e soma.

### Soma de "Próximas parcelas" calculada no front

**Aceitável**, com uma condição. A lista vem da data mais futura para a mais antiga, então as
parcelas futuras chegam na primeira página e a soma fica completa em praticamente todos os casos.
Ela só fica errada quando há mais parcelas futuras que o tamanho da página (o último item
carregado ainda é futuro). Nesse caso, `features/transactions/components/transaction-list.tsx:126-145`
deve mostrar **"Mais de N parcelas"** sem a soma, ou **"R$ X nas carregadas"**, até haver um total
vindo da API. Pode ficar para depois (raro, e não troca um número por outro sem avisar se a
condição for aplicada).

### Para depois (não bloqueia)

1. A condição acima, da soma de "Próximas parcelas" (ou um total na API).
2. Seed/backend: cor só para as 8 categorias de despesa principais (§16), para a regra de
   "vazada" ser rara e as cores ficarem estáveis entre telas com filtros diferentes.
3. /autorizar: o sobretítulo "O que ele poderá fazer" agora tem um item ✕; considerar "O que ele
   poderá — e não poderá — fazer".
4. Lista de Lançamentos: como a marca depende da ordem da lista, uma categoria que colide pode
   alternar entre cheia e vazada ao trocar filtros. Aceitável até o item 2.
