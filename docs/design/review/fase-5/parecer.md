# Parecer de design — Fase 5, "Editar painel"

**Revisão:** designer-ux-ui · 24/11/2026 · branch `feat/fase-5-personalizacao`
**Referência:** `fase5-editar-painel.pdf` (PDF de opções fora do repositório; abordagem A, aprovada com todas as recomendações)
**Capturas:** as 12 do front nesta pasta + `revisao-*.png` (geradas nesta revisão: tablet 800,
teclado/foco no escuro, gaveta com oculto, celular do casal com bloco movido, diálogo de descarte).

## Resultado final: **APROVADO** (2ª rodada, 24/11/2026)

O front corrigiu os 4 itens da 1ª rodada; `pnpm check` e E2E verdes. Conferido nas capturas novas
(`visao-geral-tablet-800-{light,dark}.png`, `editar-painel-tablet-800-{light,dark}.png`,
`editar-painel-casal-desktop-{light,dark}.png`, `editar-painel-casal-tablet-800-*.png`) e no código:

| Item                                      | Situação                                                                                                                        | Onde                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| 1. Tablet: meia largura recebe Pequeno    | **Resolvido.** Orçamento em lista com nomes, Próximas parcelas sem sobreposição, Para onde foi sem %; linha inteira segue `md`. | `dashboard-board.tsx:255-258`            |
| 1b. Próximas parcelas: barra pelo tamanho | **Resolvido** (96 px no celular, 128 px do tablet em diante).                                                                   | `upcoming-installments-block.tsx`        |
| 2. Casal em edição: fixos inertes         | **Resolvido.** Convite, Saldo do acerto e Membros/Sair esmaecidos e `inert` (fora do Tab e do clique) a partir de 640 px.       | `dashboard-board.tsx:264-268`            |
| 3. Foco ao ocultar o último bloco         | **Resolvido:** vai para "Mostrar {bloco}".                                                                                      | `use-dashboard-editor.ts:267-272`        |
| 4. `<p>` com skeleton                     | **Resolvido** (`div`).                                                                                                          | `components/layout/page-headline.tsx:44` |

Observação sem bloqueio (pode ficar para depois): no casal entre 640 e 1023 px os dois tamanhos
(Metade/Inteira) ocupam a linha toda, então trocar a largura não muda nada na tela naquele momento.
Isso segue a proposta ("a largura escolhida fica guardada para o computador"). Se alguém estranhar,
dá para acrescentar abaixo do seletor: "No computador".

A barra fixa "Menu / Lançar" no meio das capturas de 800 px é efeito da captura de página inteira,
não um defeito.

---

## 1ª rodada (histórico): **AJUSTES NECESSÁRIOS** (2 itens bloqueavam; o resto era menor)

A implementação segue a proposta com fidelidade: fila em 12 colunas com P/M/G (casal
Metade/Inteira), último da linha esticado com o tracejado "se estica até aqui", gaveta de ocultos
no topo, Resumo travado na linha inteira com cadeado, Saldo do acerto fixo, Subir/Descer +
alça + teclado (Espaço/setas/Esc), anúncios, rascunho com Salvar/Cancelar/Restaurar (Desfazer
10 s), descarte com resumo das mudanças, dica de primeiro uso, celular em tela cheia com barra
fixa. Tokens corretos (nada de cor/sombra literal; no escuro o bloco erguido usa
`surface-overlay` e a sombra do token é `none`). O que falta é o tablet e o casal em edição.

---

## Respostas aos 5 pontos

### 1. Texto do casal (gênero neutro) — **ajustado por mim**

A troca do front ("…{nome} continua vendo o painel do casal do jeito que escolheu") é neutra,
mas sugere que a outra pessoa **escolheu** algo — falso quando ela nunca mexeu (e insinua um dado
do outro, o que evitamos por privacidade). Troquei por uma frase neutra, mais curta e sempre
verdadeira:

> **Esta arrumação é só sua: o painel de {nome} continua como está.**

- `apps/web/src/features/couple/components/couple-space.tsx:300` (teste atualizado em
  `components/dashboard/edit-dashboard.test.tsx:368`).
- Celular mantido: "Só muda o que você vê. {nome} mantém o próprio painel." (neutro e correto).
- Sem pessoa no casal: "…quem entrar no casal arruma o próprio painel." — aprovado.

### 2. Ordem padrão do casal — **aprovada**

Resumo (Inteira) · Quem pagou + Por categoria (Metade/Metade) · Últimas despesas + Acertos
(Metade/Metade) é exatamente a página 8 da proposta. Últimas despesas antes de Acertos está
certo: despesa é o uso frequente; acerto é eventual e o saldo já está fixo no topo.

### 3. Conteúdo adaptado por largura — **aprovado no desktop; falha no tablet (bloqueia)**

Desktop 1440 confere com a proposta: Evolução P sem legenda e 1 mês a cada 3; Para onde foi P
com 6 + "Outras" e sem %; Fluxo 4/6/12 meses (G usa a série de 12); Maiores gastos P sem
pagamento; Orçamento P em lista e M/G em duas colunas; Próximas parcelas M com barra e "termina
em". Na visualização o bloco esticado usa a largura real (`sizeForSpan`) — bom.

**Bloqueio A — tablet (640–1023 px).** Ver `revisao-tablet-800-visao.png` e
`revisao-tablet-800-edicao.png`. Os blocos Pequenos ocupam **metade** da tela, mas recebem
conteúdo `md`:

- Orçamento x realizado abre duas colunas em ~330 px: o **nome da categoria some** e
  "R$ 1.100,00" vaza para fora do bloco.
- Próximas parcelas (na edição) monta 4 colunas: "parcela 4 de 10" fica **sobreposto** a
  "termina em jun/27" e o nome vira "S…".
- Para onde foi mostra a coluna de % espremida.

Correção (front): no tablet, bloco de meia largura (span 6) deve receber `sm`; linha inteira, `md`.

- `apps/web/src/components/dashboard/dashboard-board.tsx:266` (visualização) e `:545` (edição):
  hoje `desktop ? … : 'md'`. Passar `tabletUp && span === 6 ? 'sm' : 'md'` (no celular segue
  `md`, como antes da Fase 5).
- Defesa extra: `upcoming-installments-block.tsx:115` e `:128` ligam a coluna da barra com
  `tablet:`; que dependa só de `detailed` (o tamanho já resolve).
- Acrescentar o tablet (800 px) ao spec de capturas e ao teste de componente.

### 4. WCAG 2.2 AA — **aprovado com 2 ajustes**

Conferido: foco visível (2 px `--color-focus`) na alça, rádios de largura (`has-focus-visible`),
Subir/Descer/Ocultar — ver `revisao-desktop-escuro-foco.png`; alça "pega" com fundo de destaque

- borda sólida no bloco (não só cor: `aria-pressed` e anúncio); alternativa ao arrastar (2.5.7);
  alvos 32 px no desktop e 40 px no celular (2.5.8); conteúdo dos blocos `inert` na edição (fora
  do Tab e do leitor); anúncios em região `polite` para pegar/mover/soltar/cancelar/ocultar/
  mostrar/largura/restaurar; título focado ao entrar; foco volta ao "Editar painel" ao sair;
  nome acessível "Editar painel" contém o texto visível "Editar" (2.5.3); movimento só pelos
  tokens `--motion-*`, zerados com `prefers-reduced-motion` (inclusive o `dropAnimation` e o
  `transition` do dnd-kit via `useMotionToken`); inclinação só com `motion-safe:`. Contraste dos
  textos de controle OK nos dois temas; o conteúdo esmaecido (60%) é intencional e está inerte.

**Bloqueio B — casal: Saldo do acerto, convite e Membros continuam ativos na edição.**
Ver `editar-painel-casal-desktop-dark.png`: "Registrar acerto", "Sair do casal" e "Registrar
acerto de R$ 612,35" ficam clicáveis e no Tab durante a edição. Abrir o acerto ou sair do casal
no meio de um rascunho é exatamente o que a edição deve impedir, e destoa dos blocos (inertes).

- `dashboard-board.tsx:198-207`: na edição (`inlineEditing`), envolver `before`, o
  `pinnedTop.content` (dentro do `PinnedFrame`) e `after` no mesmo `<div inert
className="opacity-60 select-none">` usado nos blocos.

Menores (não bloqueiam):

- `use-dashboard-editor.ts:273` — ao ocultar o **último** bloco visível, o foco vai para a
  `<section>` da gaveta (sem contorno, `dashboard-board.tsx:373`). Melhor focar o botão
  "Mostrar {bloco}" recém-criado (`{id}:show`): visível e já é a ação de volta.
- `page-headline.tsx:43` — `<p>` envolve o `<Skeleton>` (`<div>`) enquanto a frase carrega; o
  React acusa HTML inválido no console. Trocar o `<p>` por `<div>` (sem mudança visual).

### 5. Celular 360 em tela cheia — **aprovado (com ajuste aplicado)**

Tela cheia com título focado, "Pessoal/Casal" no canto, Subir/Descer/Ocultar de 40 px, linha
movida destacada + frase anunciada visível, ocultos logo abaixo, Restaurar padrão no fim e barra
fixa Cancelar/Salvar com `safe-area`. Salvando e erro ("Tentar de novo") como na proposta.
Diálogo de descarte com o resumo das mudanças (`revisao-celular-casal-descartar.png`).

Ajuste aplicado: os nomes eram cortados ("Quem pagou, mês a …", "Últimas despesas do …") — ver
item de estilo abaixo.

---

## Correções que apliquei (só CSS/copy)

| Arquivo                                                                                         | O que mudou                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/web/src/components/dashboard/dashboard-board.tsx` (cabeçalho do bloco editável, ~682-711) | Linha com `flex-wrap` e título sem `truncate` (`flex-1 basis-24`, quebra em 2 linhas): no P do desktop "Para onde foi o dinheiro" e "Orçamento x realizado" deixam de virar "Para onde foi o dinh…"; no tablet os botões descem para a linha de baixo. |
| `dashboard-board.tsx` (linha do celular, `MobileRow`)                                           | Nome sem `truncate`; descrição com `line-clamp-2`.                                                                                                                                                                                                     |
| `apps/web/src/features/couple/components/couple-space.tsx:300`                                  | Nova frase neutra (item 1).                                                                                                                                                                                                                            |
| `couple-space.tsx:112`                                                                          | "Cada um, mês a mês" (repetia o título) → "Quanto cada pessoa pagou em cada mês".                                                                                                                                                                      |
| `apps/web/src/features/overview/components/personal-blocks.tsx:81`                              | "Entrou, saiu e sobrou, 6 meses" → "Entrou, saiu e sobrou mês a mês" (o número de meses agora depende da largura).                                                                                                                                     |
| `apps/web/src/components/dashboard/edit-dashboard.test.tsx:368`                                 | Asserção da frase do casal.                                                                                                                                                                                                                            |

Verificado depois: capturas `revisao-*.png` regeradas; `pnpm lint`, `pnpm --filter @repo/web
typecheck` e `test` (282 testes) verdes; Prettier ok.

## Para o front (em ordem)

1. **[Bloqueia]** Tablet: conteúdo `sm` nos blocos de meia largura — `dashboard-board.tsx:266`
   e `:545`; `upcoming-installments-block.tsx:115/128`. Captura de 800 px no spec.
2. **[Bloqueia]** Casal em edição: `before`, Saldo do acerto e Membros `inert` + esmaecidos —
   `dashboard-board.tsx:198-207`.
3. Foco ao ocultar o último bloco → "Mostrar {bloco}" — `use-dashboard-editor.ts:273`.
4. `<p>` → `<div>` no lead — `components/layout/page-headline.tsx:43`.

Os quatro itens foram corrigidos e conferidos na 2ª rodada (ver o topo).
