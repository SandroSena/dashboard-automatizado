# Parecer de design: Fase 6 (parcelas e meses futuros)

Revisão de 25/11/2026, feita pelo designer antes de a fase ser dada como pronta. Comparei as
40 capturas desta pasta (10 telas × 1440/360 × claro/escuro) com o PDF aprovado
`fase6-parcelas.pdf` (PDF de opções fora do repositório), no qual o usuário escolheu todas as recomendações:
1A, 2A, 3G1, 4B, 5C e 6L2, com R1 = "saldo até hoje".

## Parecer final (2ª rodada, 25/11/2026): **aprovado**

Revisei a última rodada do frontend com as 40 capturas refeitas
(`CAPTURE=1 pnpm --filter @repo/web test:e2e --project=desktop fase6-capturas`, 43 passaram). Os
pendentes P1 a P7 foram resolvidos, e o contrato novo da API (busca agrupada,
`installment-purchases` com `remainingCentsTotal`) está ligado. Fiz um ajuste pequeno (C8). A
fase pode ser dada como pronta.

| #   | Tela                               | Veredito final | O que conferi nesta rodada                                                                                                                                                                                                                                            |
| --- | ---------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Seletor de mês                     | **Aprovado**   | Sem mudança.                                                                                                                                                                                                                                                          |
| 2   | Painel num mês futuro              | **Aprovado**   | P2: barras hachuradas com altura mínima, e a hachura agora aparece. P3: meses futuros do eixo em itálico (Evolução e Fluxo). P4: o "—" é lido como "sem valor" (`kpi-stat.tsx`, coberto por teste).                                                                   |
| 3   | Casal num mês futuro               | **Aprovado**   | Sem mudança; hachura na cor de cada pessoa.                                                                                                                                                                                                                           |
| 4   | Visão geral, Próximas parcelas     | **Aprovado**   | Sem mudança.                                                                                                                                                                                                                                                          |
| 5   | Editar parcela                     | **Aprovado**   | Sem mudança.                                                                                                                                                                                                                                                          |
| 6   | Compra parcelada, pessoal          | **Aprovado**   | P5: no 360, "termina em jun/27" desce inteiro, sem quebrar no meio. P7: o ícone de "próxima" ficou em `text-accent`.                                                                                                                                                  |
| 7   | Compra parcelada, casal            | **Aprovado**   | Selo "aberta" com os valores alinhados (C4) mantido.                                                                                                                                                                                                                  |
| 8   | Lançamentos, "Só parcelados"       | **Aprovado**   | P1: "Falta pagar, ao todo: R$ 2.190,30" aparece na linha-resumo, à direita no computador e na linha de baixo no 360, como foi decidido. O filtro Pagamento continua valendo no modo "Por compra" (o endpoint agregado aceita `paymentMethod`).                        |
| 9   | Busca com compra                   | **Aprovado**   | O contrato novo traz o período "de 08 set a 08 jun/27". **C8 (feito):** no 360 o período descia para a linha de baixo começando por "·". Agora, no celular, o período fica sempre na própria linha e sem o "·"; do tablet para cima continua na mesma linha, com "·". |
| 10  | Sair do casal com despesas futuras | **Aprovado**   | P6: só o botão "Entendi" (o `ConfirmDialog` ganhou a opção de esconder o "Cancelar"). O texto simplificado (C7) foi mantido.                                                                                                                                          |

**C8:** `apps/web/src/components/layout/search-field.tsx`, na linha da compra: `flex-col` no
celular e `tablet:flex-row` no tablet; o "·" fica `hidden tablet:inline` e `aria-hidden`.
`pnpm --filter @repo/web test` passa sem falhas.

Nenhum ajuste fica pendente para a fase 6.

## 1ª rodada (histórico): aprovado com ajustes

A fase segue o PDF em todos os itens: seletor em três grupos, painel com "—" e o motivo,
"Já lançado", gasto futuro tracejado, barras hachuradas, painel "Compra parcelada", busca com
um resultado por compra, pílula "Só parcelados" e lista "Por compra". Tokens, claro/escuro e o
texto em pt-BR estão consistentes. Os problemas que encontrei já foram corrigidos (tabela
abaixo), e as capturas foram refeitas. Nenhum dos ajustes que ficaram pendentes impede a
entrega. O único que depende de trabalho de outra frente é o "Falta pagar, ao todo" (P1),
que espera a API.

## Por tela

| #   | Tela (capturas)                                              | Parecer                          | Observações                                                                                                                                                                                                                                                                                                                              |
| --- | ------------------------------------------------------------ | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Seletor de mês (`seletor-de-mes-*`)                          | **Aprovado**                     | Grupos "Próximos meses · com parcelas lançadas", "Este mês" e "Meses anteriores", como na opção 1A. O mês atual tem ✓ e fundo de hover. No 360, a lista cabe na folha e o mês atual aparece sem precisar rolar.                                                                                                                          |
| 2   | Painel num mês futuro (`painel-mes-futuro-*`)                | **Aprovado com ajustes**         | A faixa "Mês futuro…" tem borda em destaque e não usa tom de alerta. Os 4 KPIs seguem a opção 2A. O gráfico segue G1: faixa de fundo, linha "hoje", tracejado com ponto vazado e Recebido parando em hoje. **Corrigido:** gráficos em branco no 360, rótulo "R$ 312,9" e texto da faixa cruzando "hoje" (C1–C3). Pendentes: P2, P3 e P4. |
| 3   | Casal num mês futuro (`casal-mes-futuro-*`)                  | **Aprovado**                     | Saldo "Acumulado até hoje (25 nov) … Não muda com o mês escolhido." segue R1. "Gastos do casal · já lançados", hachura na cor de cada pessoa e legenda "Já lançado (mês futuro)". Privacidade: só dados do casal.                                                                                                                        |
| 4   | Visão geral, Próximas parcelas (`visao-geral-proximas-*`)    | **Aprovado**                     | As linhas viraram botões com seta e mostram "parcela 4 de 10". O rodapé "Ao todo, R$ 2.190,30 ainda a pagar em parcelas." está certo. No mês atual não aparece faixa nem linha "hoje", como deveria.                                                                                                                                     |
| 5   | Editar parcela (`editar-parcela-*`)                          | **Aprovado**                     | O resumo "Parcela 3 de 10 de uma compra de R$ 3.129,00 · As alterações valem só para esta parcela" tem o botão "Ver a compra inteira" (opção 4B).                                                                                                                                                                                        |
| 6   | Compra parcelada, pessoal (`compra-parcelada-*`)             | **Aprovado**                     | Painel de 560px no computador e folha inferior no celular. O escuro usa superfície mais clara (Carbon). Estado com ícone + texto (passou, próxima, a vencer) e "3 de 10 já passaram · R$ 938,70". Ver P5 (quebra de linha no 360).                                                                                                       |
| 7   | Compra parcelada, casal (`compra-parcelada-casal-*`)         | **Aprovado com ajustes (feito)** | Mostra "Laura pagou" em cada parcela (R4) e "casal, metade de cada um". **Corrigido:** o "aberta" ficava no lugar da seta e desalinhava a coluna de valores (C4).                                                                                                                                                                        |
| 8   | Lançamentos, "Só parcelados" (`lancamentos-so-parcelados-*`) | **Aprovado com ajuste pendente** | Pílula ligada (preenchida + ✓), "Limpar filtros", alternância "Por compra / Por dia" e linha da compra igual à opção L2. Falta o "Falta pagar, ao todo" (P1).                                                                                                                                                                            |
| 9   | Busca com compra (`busca-compra-*`)                          | **Aprovado com ajustes (feito)** | Um resultado "Seguro do carro · 10 parcelas" com "próxima: 08 dez · 4/10". **Corrigido:** no 360 o campo de busca ficava fora da tela e o nome era cortado para "S…" (C5, C6).                                                                                                                                                           |
| 10  | Sair do casal com despesas futuras (`sair-do-casal-*`)       | **Aprovado com ajustes**         | **Corrigido:** o mesmo aviso aparecia três vezes (descrição, título e corpo) (C7). Pendente: P6 (um botão só).                                                                                                                                                                                                                           |

## Desvios do frontend: decisões

1. **Token `--size-overlay-panel: 560px`: aprovado.** Faz parte da família `--size-overlay-*`
   (busca 420, menu 360). O valor é o do PDF aprovado. Vale do tablet para cima; no celular
   o painel vira folha inferior, como já está em `tokens.md`. Registrado em
   `design-system-v0.md` §18.
2. **Manchete e KPI sem contagem de parcelas: aprovado.** "Em fevereiro de 2027 já estão
   lançados R$ 312,90 em gastos." e "Sem comparação com janeiro" são sempre verdade. O PDF já
   dizia que "todos em parcelas" só aparece quando for verdade, e sem esse dado da API o certo
   é não afirmar.
3. **Recebido num mês futuro: valor se houver receita, senão "—": aprovado.** Receita lançada
   é um fato, não uma previsão, e o rótulo "Já lançado" deixa isso claro. Saldo e taxa de
   poupança continuam "—" ("Aparece quando o mês começar"), como na opção 2A.
4. **"Últimas despesas do casal" respeitando o mês: aprovado.** O subtítulo diz o recorte:
   "Fevereiro · já lançadas" num mês futuro e "Até 25 nov" no mês atual.
5. **Diálogo do 409 com "Entendi" e "Cancelar": aprovado com ajuste (P6).** "Entendi" como
   ação principal está certo, porque não há nada a confirmar. Mas "Cancelar" faz a mesma
   coisa (fecha), e dois botões com o mesmo efeito confundem. O ideal é **um botão só,
   "Entendi"**. Esc e o "Ver a compra inteira" continuam funcionando.
6. **"Falta pagar, ao todo" na lista "Por compra" (vem da API em `remainingCentsTotal`):** fica
   **na linha-resumo acima da lista**, alinhado à direita, como na opção L2 do PDF:
   `1 compra parcelada com parcela em novembro de 2026 ……… Falta pagar, ao todo: R$ 2.190,30`.
   - Rótulo em `text-body-sm text-text-subtle` e valor em `MoneyText` (sem tom semântico, como
     o "falta R$ X" de cada linha), em `font-semibold text-text`.
   - No 360 o texto desce para a linha de baixo (`flex flex-wrap justify-between gap-x-4`).
   - Enquanto carrega, mostrar `Skeleton` com a largura do valor. Se o total for 0 (só
     receitas ou nada a vencer), esconder o trecho; não mostrar "R$ 0,00".
   - Arquivo: `apps/web/src/features/transactions/components/purchase-list.tsx`, no `<p>` do
     `PurchaseList` (hoje na linha ~190).
   - Não repetir esse total em outro lugar da tela: o "Ao todo…" de Próximas parcelas é de
     outro bloco.

## Ajustes feitos nesta revisão (C)

| #   | O quê                                                                                                                                                                                                                                                                                                                         | Onde                                                                                 |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| C1  | Gráficos em branco no 360 (Evolução sem linhas, Fluxo sem barras). A captura de página inteira mede o gráfico de novo e a animação do Recharts recomeça do zero. O contexto de captura passou a usar `reducedMotion: 'reduce'`, o que também confere o caminho sem movimento.                                                 | `apps/web/e2e/fase6-capturas.desktop-only.spec.ts`                                   |
| C2  | Compacto abaixo de R$ 1.000 mostrava "R$ 312,9", que parece um valor cortado. Agora mostra reais inteiros ("R$ 313"); "R$ 12,5 mil" não muda. Teste novo.                                                                                                                                                                     | `apps/web/src/lib/format/money.ts`, `format.test.ts`                                 |
| C3  | "meses futuros: só o que já foi lançado" cruzava a linha "hoje" quando a faixa era estreita (360). O texto só aparece com faixa ≥ 220px; a legenda "Tracejado: …" logo abaixo já explica.                                                                                                                                     | `apps/web/src/components/charts/evolution-chart.tsx` (`BandLabel`)                   |
| C4  | "aberta" no lugar da seta desalinhava os valores da coluna. Virou selo `Badge tone="accent"` ao lado do estado, e a seta fica em todas as linhas. "Laura pagou" não quebra mais (`whitespace-nowrap`, `flex-wrap`). O leitor de tela continua ouvindo "…, aberta".                                                            | `apps/web/src/features/transactions/components/purchase-panel.tsx`                   |
| C5  | Busca no 360: o cabeçalho tinha altura fixa com `items-center`, então os resultados transbordavam para cima e escondiam o campo. Agora tem altura mínima e alinha ao topo. O erro já existia antes desta fase, mas só apareceu agora.                                                                                         | `apps/web/src/components/layout/app-header.tsx`                                      |
| C6  | Resultado de compra na busca: no 360 o nome virava "S…". O selo "10 parcelas" agora desce de linha (`flex-wrap`).                                                                                                                                                                                                             | `apps/web/src/components/layout/search-field.tsx`                                    |
| C7  | Texto do 409 mais simples e sem repetir. Descrição: "Quem sai perde o acesso ao espaço do casal. Antes, veja o que falta resolver." Corpo: "O casal tem 4 despesas com data futura (parcelas, por exemplo), somando R$ 1.600,00 até 12 de março de 2027. Para sair, espere essas datas passarem ou exclua esses lançamentos." | `apps/web/src/features/couple/components/members-panel.tsx`, `installments.test.tsx` |

`pnpm --filter @repo/web test`: 35 arquivos e 323 testes verdes. Lint e Prettier sem avisos nos
arquivos alterados. As 40 capturas foram refeitas
(`CAPTURE=1 pnpm --filter @repo/web test:e2e --project=desktop fase6-capturas`, 43 passaram).

## Ajustes pendentes (para o frontend)

| #   | Prioridade | O quê                                                                                                                                                                                                                                                                                                                                                                                                |
| --- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | Média      | "Falta pagar, ao todo" na linha-resumo da lista "Por compra" (decisão 6 acima), assim que `remainingCentsTotal` chegar.                                                                                                                                                                                                                                                                              |
| P2  | Baixa      | Fluxo de caixa num mês futuro: com R$ 312,90 numa escala de R$ 20 mil, a barra hachurada tem cerca de 1px e parece um traço sólido, então a hachura não aparece. Usar **altura mínima de 4px** para barras com valor > 0 (o PDF usava 2px; 4px é o mínimo para as listras aparecerem). A escala continua a mesma; o tooltip e a tabela dão o valor exato. `cash-flow-chart.tsx` (`hatchedBarShape`). |
| P3  | Baixa      | Rótulos do eixo X dos meses futuros em itálico (`.ax.fut` do PDF), no Evolução, no Fluxo e no Quem pagou. É um segundo sinal, além da faixa e da hachura, e não depende de cor.                                                                                                                                                                                                                      |
| P4  | Baixa      | Leitor de tela nos KPIs com "—": hoje ele lê o travessão e depois o motivo. Prefira o valor com `<span aria-hidden>—</span><span class="sr-only">sem valor</span>`. `personal-blocks.tsx` (`DASH`).                                                                                                                                                                                                  |
| P5  | Baixa      | No 360, "7 parcelas · termina em jun/27" quebra e deixa "jun/27" sozinho na linha. Coloque "termina em jun/27" num `<span class="whitespace-nowrap">`. `purchase-panel.tsx` (~l. 287).                                                                                                                                                                                                               |
| P6  | Baixa      | 409 de despesas futuras: só o botão "Entendi" (decisão 5). Precisa de uma opção no `ConfirmDialog` para esconder o "Cancelar", com o foco inicial em "Entendi".                                                                                                                                                                                                                                      |
| P7  | Baixa      | Ícone de "próxima" na cor de destaque (`text-accent`), como no PDF. Hoje é `text-text`. O negrito já diferencia; isto é só um reforço.                                                                                                                                                                                                                                                               |

## Checagens (WCAG 2.2 AA, dataviz, responsivo)

- **Tokens:** não encontrei cor literal. A hachura usa a cor de série (`--color-negative`,
  `--color-member-a/b`) e a faixa usa `surface-sunken` (claro) ou `surface-raised` (escuro),
  sem cor nova. O único token novo é o `--size-overlay-panel`.
- **Estado não só por cor:** mês futuro = faixa + linha "hoje" + tracejado ou hachura +
  legenda "(mês futuro)" + "(já lançado)" na tabela. Parcelas = ícone + texto. "Só parcelados"
  ligado = preenchimento + ✓ (`aria-pressed`). Pessoa = bolinha + nome.
- **Contraste:** textos secundários em `text-subtle` (≥ 4.5:1 nos dois temas). Hachura de 2px
  na cor de série sobre a superfície fica ≥ 3:1. O "Sair do casal" bloqueado tem pouco
  contraste, mas é um controle desabilitado, que a norma isenta, e tem o motivo escrito logo
  abaixo.
- **Foco e teclado:** as linhas de parcela, as compras da lista e as Próximas parcelas são
  `<button>` com `focus-ring`. O painel volta o foco ao fechar. A busca mantém combobox,
  listbox e option. O foco não aparece nas capturas; conferi no código.
- **Alvos:** linhas de 40px ou mais, pílula de 32px e seta "← Parcela 2" de 24px ou mais.
- **Movimento:** o Recharts respeita `prefers-reduced-motion` (`useChartAnimation`). As
  capturas agora usam esse caminho.
- **Responsivo:** 360 e 1440 conferidos nos dois temas. A barra inferior "Menu / Lançar"
  aparece no meio das capturas de página inteira por causa da captura; no aparelho, ela fica
  fixa embaixo.
- **Privacidade:** casal mostra só dados do casal. Nenhum mês futuro ou total revela parcelas
  pessoais da outra pessoa.
