# Parecer de design: Fase 7 (o painel no primeiro mês, opção A "Mês em foco")

Revisão de 25/11/2026. Comparei as 28 capturas desta pasta (`primeiro-mes-*` e `historico-*`,
painel e casal, 1440/360, claro/escuro, mais dia aberto, régua "na frente", selo "Novo",
Editar painel e mês futuro) com o PDF aprovado `fase7-painel-primeiro-mes.pdf` (PDF de opções fora do repositório).
O usuário escolheu:

- a opção A "Mês em foco";
- o casal completo;
- estimativa só a partir do dia 5;
- aviso com margem de 5 p.p.;
- Fluxo de caixa e Maiores gastos ocultos no padrão.

Depois dos ajustes refiz as capturas com `FASE7_MODE=primeiro-mes|historico pnpm --filter @repo/web
exec playwright test -c e2e/fase7.config.ts` (banco `finance_fase7`, API :3107, web :5187): 10 e
18 passaram.

## Parecer final (2ª rodada, 25/11/2026): **Aprovado**

Conferi os ajustes do frontend com as capturas refeitas (`FASE7_MODE=primeiro-mes` e
`historico`, `fase7.config.ts`: 10 e 18 passaram):

- **P1 – feito.** No mês futuro, o Ritmo do mês tem linha tracejada com ponto vazado e a
  legenda "Gasto já lançado (mês futuro)", igual à Evolução logo abaixo.
- **P2 – feito.** A legenda do calendário tem a amostra tracejada: "ainda não chegou" no mês
  atual e "nada lançado" no mês futuro. No mês futuro, "sem gasto" sai da legenda.
- **P3 – feito.** No 360, os dias sem gasto levam um "–" embaixo do número. A diferença
  deixa de depender só da cor.

Com C1–C6 (abaixo) e P1–P3, as 8 telas ficam **aprovadas**. Só P4 continua aberto: é pedido
futuro ao backend e não bloqueia.

## 1ª rodada (histórico): aprovado com ajustes

A composição segue o PDF:

- manchete "Sobram … até agora";
- régua do mês;
- KPIs com contexto no 1º mês;
- nota "a comparação começa em dezembro";
- Ritmo do mês com estimativa marcada três vezes (tracejado, ponto vazado e a palavra "estimativa");
- calendário com valor escrito;
- Destaques;
- Recentes;
- Semanas no lugar da Evolução;
- Orçamentos e Parcelas vazios em uma linha.

O casal tem tudo o que o PDF pedia, sem régua (o casal não tem receita) e com privacidade
respeitada. Os problemas visuais que achei foram corrigidos (C1–C5). O que fica para o frontend
são melhorias pequenas (P1–P4); nenhuma impede a entrega.

## Por tela

| #   | Tela (capturas)                                   | Parecer                          | Observações                                                                                                                                                                                                                                                                        |
| --- | ------------------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Painel, 1º mês (`primeiro-mes-painel-*`)          | **Aprovado com ajustes (feito)** | Hierarquia igual à do PDF. "Já saiu" (destaque) e "Mês" (neutro) são barras separadas na mesma escala, com o tracejado do calendário. KPIs sem seta enganosa. **Corrigido:** "R$ 2,4 mil" vazava da célula (C1); o rótulo "Entrou R$ 12,5 mil" era cortado pela linha "hoje" (C3). |
| 2   | Painel com histórico (`historico-painel-*`)       | **Aprovado**                     | KPIs voltam com "vs out/26", Ritmo ganha "Outubro, para comparar" pontilhado e a Evolução mensal volta. No escuro a escala inverte com coerência: mais gasto = mais claro.                                                                                                         |
| 3   | Régua "na frente" (`historico-regua-na-frente-*`) | **Aprovado**                     | Ícone de atenção em `warning`, texto neutro, nada vermelho. "Vale segurar um pouco até o dia 30" está em linguagem simples.                                                                                                                                                        |
| 4   | Dia aberto (`*-dia-aberto-*`)                     | **Aprovado**                     | Diálogo no computador e folha inferior no 360. Título "Quinta, 5 de novembro", sinal +/− e cor nos valores.                                                                                                                                                                        |
| 5   | Casal, 1º mês e com histórico (`*-casal-*`)       | **Aprovado com ajustes (feito)** | Ritmo, Quem pagou semana a semana, Dias e Destaques do casal: tudo como no PDF. O saldo do acerto fica no topo, do ponto de vista de quem vê. **Corrigido:** no 360 o rótulo "hoje" batia no "R$ 1,9 mil" da estimativa (C4).                                                      |
| 6   | Selo "Novo" e aviso (`historico-selo-novo-*`)     | **Aprovado com ajuste (feito)**  | Blocos novos entram no fim com o selo `Badge`. O aviso tem borda em destaque e não usa tom de alerta. **Corrigido:** texto mais simples (C5).                                                                                                                                      |
| 7   | Editar painel (`historico-editar-painel-novo-*`)  | **Aprovado**                     | A régua fica fora dos blocos móveis (é cabeçalho), como no PDF; 11 blocos no catálogo.                                                                                                                                                                                             |
| 8   | Mês futuro (`historico-mes-futuro-*`)             | **Aprovado com ajustes**         | **Corrigido:** os dias sem nada lançado apareciam como "sem gasto"; agora ficam tracejados e são lidos como "nada lançado" (C2). Pendentes: P1 (Ritmo tracejado num mês futuro) e P2 (legenda).                                                                                    |

## Decisões pedidas

1. **Tokens `--color-seq-1..4`: aprovados.**
   - A mistura é em OKLab (em OKLCH a matiz passaria pelo verde).
   - O número usa `text` nas faixas 1–2 e `accent-contrast` nas 3–4.
   - `tokens.test.ts` prova, nos dois temas e para os 6 destaques mais 36 matizes: texto ≥ 4,5:1 e faixas vizinhas a ΔE ≥ 0,05.
   - Tirei o "Proposta — aguarda aprovação" do código.
   - Documentado em `docs/design/tokens.md` ("Escala sequencial") e em `design-system-v0.md` §19.
2. **Aviso de blocos novos e selo "Novo": aprovados.**
   - Nome do botão: fica **"Arrumar o painel"**. Testei "Editar painel": repetiria o nome do botão do cabeçalho com outra função visual, e dois botões com o mesmo nome confundem o leitor de tela (o teste em modo estrito também pegou isso). "Entendi" grava e tira o selo, como pedido.
   - O texto ficou: "… Eles entraram no fim, com o selo “Novo”. Para mover ou ocultar, use “Editar painel”."
3. **Barra alta cortada com "↑": aprovada.** É o que o PDF pedia ("R$ 11 mil ↑" escrito no topo). O valor exato fica no tooltip e em "ver tabela".
4. **Limite de 21rem para os valores no calendário: aprovado, com ajuste (C1).** Com 21rem a célula tem cerca de 44px, e "R$ 2,4 mil" não cabia (vazava no claro e cortava em "R$ 2,4 mi" no escuro).
   - Até R$ 999 a célula mostra "R$ 749".
   - De R$ 1 mil para cima mostra só "2,4 mil". A legenda em reais e o nome acessível completo dão o contexto.
5. **Desvios:**
   - **Ordem no celular segue o layout: aprovado.** Não mudar o padrão. Trocar a ordem para Ritmo → Dias → Destaques → Para onde foi → Recentes desmontaria o par Ritmo + Para onde foi no computador (8 + 4 colunas). Além disso, o que a pessoa arruma em "Editar painel" precisa valer igual nos dois tamanhos. "Para onde foi" logo depois do Ritmo também responde bem no celular.
   - **KPIs em 1 coluna no 360: aprovado.** Em 2×2, "R$ 12.480,00" no tamanho de KPI não cabe em ~150px sem diminuir a letra, e o número é o protagonista (princípio 2).
   - **Destaques sem variação da média: aprovado por agora.** Sem dado da API, não inventar. Fica como pedido futuro ao backend (P4).
   - **Régua some com "Com a minha parte do casal": aprovado.** A régua é do pessoal; ao lado de KPIs consolidados misturaria bases. Se um dia a API der o ritmo consolidado, ela volta.
   - **Seta › avança para meses futuros: aprovado.** É coerente com o seletor da fase 6 ("Próximos meses") e para no `maxSelectableMonth`.
   - **Nomes:** "Orçamentos" (linha vazia) está ok. "Arrumar o painel" está ok (item 2).

## Ajustes feitos nesta revisão (C)

| #   | O quê                                                                                                                                                                               | Onde                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| C1  | Valor da célula: "R$ 749" até R$ 999 e "2,4 mil" de R$ 1 mil para cima, com `whitespace-nowrap`. Corrige o vazamento e o corte.                                                     | `apps/web/src/components/charts/days-calendar.tsx` (`cellValue`)  |
| C2  | Mês futuro: dia com R$ 0 lançado fica tracejado, lido como "nada lançado" e não como "sem gasto" (que afirma algo que ainda não aconteceu).                                         | `days-calendar.tsx` (`notYet`)                                    |
| C3  | Utilitário `chart-label-halo`: contorno da cor do fundo por baixo do texto, nos rótulos do Ritmo. A linha "hoje" passa a ser desenhada antes de "Entrou", e o rótulo fica por cima. | `apps/web/src/styles/globals.css`, `month-pace-chart.tsx`         |
| C4  | Rótulo "hoje" embaixo, à direita da linha (como na Evolução da fase 6). No alto ele colidia com "estimativa / R$ 1,9 mil" no 360.                                                   | `month-pace-chart.tsx`                                            |
| C5  | Aviso de blocos novos sem travessão: "Para mover ou ocultar, use “Editar painel”."                                                                                                  | `apps/web/src/components/dashboard/dashboard-board.tsx`           |
| C6  | Documentação dos tokens e §19 do design system. Tirei o "aguarda aprovação" do `semantic.ts`. `pnpm --filter @repo/tokens test` passa (133 testes) e o build foi refeito.           | `docs/design/tokens.md`, `design-system-v0.md`, `packages/tokens` |

`pnpm --filter @repo/web test`: 37 arquivos e 354 testes passando. Lint sem avisos nos arquivos alterados.

## Pendências para o frontend (P)

| #   | Prioridade | O quê                                                                                                                                                                                                                                                                                       |
| --- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | Baixa      | Ritmo do mês num **mês futuro**: a linha é cheia, mas é só "já lançado". Pela regra G1 da fase 6, deveria ser tracejada, com legenda "Gasto já lançado (mês futuro)", igual à Evolução logo abaixo na mesma tela. `month-pace-chart.tsx` (quando `future`).                                 |
| P2  | Baixa      | Legenda do calendário: falta a amostra **tracejada** ("ainda não chegou" no mês atual, "nada lançado" no mês futuro). No mês futuro, "sem gasto" aparece na legenda sem nenhum dia usando essa cor. `DaysLegend`.                                                                           |
| P3  | Baixa      | No 360 a célula mostra só o número do dia, então "sem gasto" × "até R$ 100" fica só na cor (ΔE ≥ 0,05, mas é sutil). Sugiro um traço "–" pequeno embaixo do número nos dias sem gasto, para distinguir sem depender de cor. O valor continua no toque, no leitor de tela e em "ver tabela". |
| P4  | Futura     | Backend: variação da média por dia ("−4,8% vs out/26") para os Destaques com histórico, como no PDF; e, se quiser, o ritmo consolidado para a régua com "a minha parte do casal".                                                                                                           |

Observação sobre as capturas: no 360, a barra fixa "Menu / Lançar" aparece no meio das imagens
de página inteira. É efeito da captura (`fullPage`), não da tela; o spec do manual já resolve
isso aumentando a janela antes de capturar (`growViewportToPage`), e o de fase 7 pode fazer o
mesmo se essas imagens forem para o manual.

## Checagens (WCAG 2.2 AA e dataviz)

- **Nunca só cor:**
  - calendário com valor escrito (≥ 21rem), legenda em reais e nome acessível com data e valor;
  - entrou/saiu com + e −;
  - membros com nome;
  - estimativa com tracejado + ponto vazado + palavra;
  - régua com texto ("No ritmo." / "O gasto está na frente do calendário.").
- **Contraste:**
  - faixas `seq` provadas em teste;
  - barras de entrou/saiu com `positive`/`negative`, já validados a 3:1;
  - rótulos com halo agora legíveis sobre as linhas.
- **Foco e teclado:** o calendário é `grid` ARIA com setas, Home/End e foco único (`tabIndex` móvel), com `focus-ring`. O dia abre num diálogo (computador) ou numa folha (celular), com o fechar no canto.
- **Alvos:** células do calendário com 40px no celular (`min-h-10`) e 48px no computador.
- **Movimento:** gráficos do Recharts respeitam `prefers-reduced-motion`.
- **Privacidade:** o casal usa só os endpoints do casal. Nenhum dado pessoal de um membro entra em ritmo, calendário ou destaques do outro.
