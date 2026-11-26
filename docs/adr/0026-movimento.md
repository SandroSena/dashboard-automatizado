# 0026 — Movimento: curvas fortes, saída mais curta e "menos movimento" suave

**Status:** Aceita · 2026-11-26 (redesenho "premium", Fase 1 — protótipo aprovado pelo usuário)

## Contexto

O usuário aprovou um redesenho "premium" do app inteiro, mantendo a direção Tinta & Papel
(protótipo `docs/design/opcoes/src/premium-prototipo.html`, aba "Movimento"). A Fase 1 cuida só
da base de movimento; layout, tipografia, cor e tema escuro ficam para a Fase 2.

O movimento de antes (Lightning kinetics: `fast` 150 · `medium` 200 · `slow` 250 · curvas
`standard`/`enter`/`exit`) tinha três problemas, apontados pelo critério de Emil Kowalski
(skills `emil-design-eng` e `review-animations`, instaladas em `.claude/skills/`):

- curvas fracas (as nativas do Material), e uma de **ease-in** (`exit` = `0.4, 0, 1, 1`), que
  começa devagar justamente quando a pessoa está olhando;
- a mesma duração para entrar e sair, e quase nada respondia ao toque (botão sem `:active`);
- menus e tooltips abriam do centro, não do gatilho; o diálogo entrava "deslizando" de cima;
- com `prefers-reduced-motion` tudo virava 0ms: o app ficava duro, sem nem o fade que ajuda a
  entender o que apareceu.

## Decisão

1. **Curvas** (`--motion-easing-*`, Tailwind `ease-*`; as curvas padrão do Tailwind saem com
   `--ease-*: initial`):
   - `out` `cubic-bezier(0.23, 1, 0.32, 1)` — entrar, sair e responder ao toque;
   - `in-out` `cubic-bezier(0.77, 0, 0.175, 1)` — movimento na tela (thumb do switch, reordenar
     bloco, indicadores);
   - `drawer` `cubic-bezier(0.32, 0.72, 0, 1)` — folha mobile e painel lateral (gaveta do iOS);
   - `gentle` `ease` — cor/fundo no hover e o toast (à la Sonner).
   - **Nenhum ease-in na UI.**
2. **Durações** (`--motion-duration-*`, ms): `press` 160 · `hover` 150 · `popover` 180
   (`popover-exit` 130) · `move` 200 · `swap` 220 · `dialog` 260 (`dialog-exit` 130) · `sheet`
   420 (`sheet-exit` 260) · `toast` 400 (`toast-exit` 200) · `pulse` 1200. **A saída é sempre
   mais curta que a entrada** (quem fecha já decidiu) — há teste nos tokens.
3. **Escalas** (`--motion-scale-*`): `press` 0,97 · `press-strong` 0,95 (células do calendário) ·
   `popover` 0,97 · `dialog` 0,96. Nada nasce de `scale(0)`.
4. **Comportamentos** (`apps/web/src/styles/globals.css`):
   - clique: utilitário `press` (`:active` → `scale` 0,97, 160ms `out`) em Button, IconButton,
     abas de escopo, segmentados e chips; `press-strong` nas células do calendário;
   - diálogo central: `opacity 0 + scale 0,96` → normal, a partir do centro (o centramento fica
     no `translate` e a escala na propriedade `scale`, que compõem); sai em 130ms;
   - menu, select, popover e tooltip: `scale 0,97` + opacidade a partir do
     `transform-origin` do Radix (`--radix-*-content-transform-origin`);
   - folha e painel: curva `drawer`, 420 entra / 260 sai; o véu entra em 260 e sai em 130;
   - toast: entra pela borda onde mora (embaixo no desktop, em cima no celular) em 400ms
     `ease`, sai pela mesma borda em 200ms; o fim do arraste continua de onde o dedo soltou;
   - tooltip: só o primeiro espera (150ms) e anima; os seguintes (janela de 300ms, um Provider
     só na raiz) abrem **na hora e sem animação** (`data-state=instant-open`);
   - `transition-fast`: cor/fundo/borda/opacidade com `ease` 150ms; `scale`/`translate` com `out`
     160ms; `transition-move` (thumb do switch) com `in-out` 200ms. Nunca `transition: all`;
   - overlays do Radix seguem em keyframes (o Radix espera o `animationend` para desmontar);
   - `hover:` do Tailwind v4 já vem dentro de `@media (hover: hover)` (sem hover falso no toque).
5. **Menos movimento** (`prefers-reduced-motion: reduce`) é mais suave, não zero: os overlays
   (diálogo, folha, painel, menus, tooltip, toast) só aparecem e somem em **fade**; sai todo
   deslocamento e escala (sem `press`, sem slide); nenhuma duração passa de 200ms
   (`motion.reduced.fadeMax`, aplicado nos tokens); o pulso do Skeleton para; reordenar bloco
   troca de lugar sem deslizar. As stories emulam com `data-reduced-motion` no `<html>`
   (variante `reduced-motion` do globals.css).
6. **O que não anima** (decidido): a busca aberta pelo teclado (`/`, Ctrl+K — usada dezenas de
   vezes por dia, abre na hora); números contando (o valor troca, sem contador); gráficos se
   desenhando (Recharts com `isAnimationActive={false}` em todos — dado é para ler, não para
   assistir); parallax, cursor personalizado e rolagem sequestrada; linhas da lista no hover (só
   a cor de fundo muda).

## Consequências

- Os nomes antigos (`fast`/`medium`/`slow`, `standard`/`enter`/`exit`) saíram sem alias; todos
  os usos foram trocados (inclusive o `dashboard-board.tsx`, que lê `--motion-duration-move` e
  `--motion-easing-in-out` para o dnd-kit). `useChartAnimation` deixou de existir.
- Toda animação nova usa os tokens: curva conforme o caso (entrar/sair → `out`; mover → `in-out`;
  gaveta → `drawer`; cor → `gentle`), saída mais curta, e a versão em fade no bloco
  `reduced-motion` se tiver deslocamento ou escala.
- `TooltipProvider` fica na raiz (`app.tsx`, preview do Storybook); o atalho `<Tooltip>` só cria
  um Provider próprio quando não há um acima (testes isolados) — senão o "abre na hora" não
  funciona entre botões vizinhos.
- Ficam para a Fase 2 (junto com o novo layout): troca de mês com crossfade/desfoque (`swap`),
  linha nova acendendo na lista, entrada do painel na primeira carga e o "estica" do thumb do
  switch ao pressionar, todos descritos no protótipo.

## Fase 2 (Painel) — o que entrou

Implementado no redesenho do painel (protótipo `painelHTML`/`switchMonth`), com tokens novos
`swap-exit` 120 · `entrance` 480 · `entrance-figure` 640 · `entrance-fill` 700 ·
`highlight` 1400 (este, como o `pulse`, não encurta com menos movimento: só muda cor).

- **Troca de mês** (`useMonthSwap`, `apps/web/src/lib/motion.ts`, WAAPI, sem biblioteca;
  revisado no parecer da Fase 2): a URL muda **na hora** (a busca começa junto) e os contêineres
  com `data-swap` (número e frase do topo, medidor, cada bloco da grade) saem para o lado
  contrário em `swap-exit`. Enquanto o mês novo não chega, as consultas do painel
  (`dashboard`, `budgets`, `transactions`, `household`) guardam o mês anterior apagado
  (`setQueryDefaults(..., { placeholderData: keepPreviousData })`). Quando os números do mês
  novo chegam (`ready`: sem `isPlaceholderData`), ele entra com `blur(2px)` + ±10px em `swap`,
  `out`. Se passar de 300ms, a retenção solta, os skeletons entram e os números entram de novo
  quando chegarem. As setas pré-carregam o mês vizinho no hover/foco. Com menos movimento, só
  opacidade. Números não contam. Vale também para o painel do casal.
- **Entrada no 1º carregamento da sessão** (`useSessionEntrance`, `sessionStorage`): quando o
  topo tem dados, o contêiner ganha `data-entering` por ~1,2s e o CSS anima cada `data-enter`
  com o seu atraso — saudação 0ms (só se já abriu com dados) → saldo 60ms (desfoque 6px → 0,
  sobe 14px) → frase 130ms → medidor 150ms (a barra cresce com `scaleX`) → KPIs 190ms → grade
  240ms só com fade. Uma entrada por contêiner (sem stagger dentro dos blocos); nada bloqueia
  clique; trocar de rota depois não anima. Menos movimento: fade de 200ms, sem atraso.
- **Lançamento novo em "Lançamentos recentes"** (`useFreshIds`): depois do primeiro render, todo
  id novo ganha `data-fresh` por ~1,4s; a linha abre espaço (`grid-template-rows` 0fr → 1fr +
  opacidade, `dialog` 260ms) com `@starting-style` e acende (`accent-subtle` → transparente,
  `highlight`). O item otimista que volta do servidor com outro id não acende de novo. Menos
  movimento: a altura entra na hora, fica o fade (e o realce, que é cor).
- Gráficos continuam sem animação de desenho; o tooltip do Ritmo do mês segue o ponteiro sem
  transição de posição.

## Fase 3 (demais telas) — o que entrou

Tokens novos: `indicator` 240 · `reveal` 900 (e o tipo `masthead`, ver tokens.md).

- **Indicador deslizante** (`useSlidingIndicator`, `apps/web/src/hooks`): o fio de 2px sob o item
  ativo do menu (cor `rule`) e sob Pessoal/Casal (`accent`) desliza em `indicator` 240ms
  `in-out`, só com `transform` (`translateX` + `scaleX` sobre 100px). A pílula do segmentado
  (`SegmentedFilter` — Lançamentos, Categorias) usa `translateX` + largura (com `scaleX` os
  cantos arredondados achatariam). **Não anima ao carregar**: a transição só liga
  (`data-ready`) dois quadros depois da 1ª medida; mudanças de tamanho reposicionam sem animar.
  Menos movimento: troca de lugar na hora.
- **Cabeçalho**: preso no topo; o fio inferior só aparece depois de rolar (cor, `hover`). A busca
  vira só a lupa abaixo de 1280px; a busca pelo teclado continua abrindo na hora, sem animação.
- **Lista de Lançamentos ao trocar de filtro**: a lista anterior fica (`keepPreviousData`) e
  apaga com desfoque de 2px em `swap-exit`; a nova volta em `swap`. Transição (interrompível),
  não keyframes. Menos movimento: só a opacidade.
- **Telas de entrada** (vistas raramente, então cabe): a marca entra com revelação por
  `clip-path` em `reveal`; linha de edição, slogan e formulário em fade/subida curta, com
  atrasos de 0–400ms, a cada abertura (`useMountEntrance`). Menos movimento: fade de 200ms.
- **Botão com troca de estado** (`MorphButton` — Entrar, Criar conta, Permitir): texto →
  girando → "Pronto"; os rótulos dividem a mesma célula da grade (a largura não pula) e trocam
  em crossfade com desfoque de 2px e 4px de deslocamento (`swap`). Menos movimento: só fade.
- **Troca de mês** (ajustes da revisão da Fase 2, refeito no parecer da Fase 3): quando os
  skeletons aparecem (depois de 300ms), ficam **pelo menos 300ms** na tela, e isso é decidido na
  **exibição**, nunca na rede. O `useMonthSwap` guarda a hora em que eles apareceram (e uma cópia
  estática de cada bloco); os dados do mês novo entram no cache assim que chegam, mas a fase de
  carregamento só termina em `max(dados prontos, hora + 300ms)` — se os números chegam antes, a
  cópia dos skeletons fica por cima (`aria-hidden` + `inert`, com o pulso na mesma fase do
  original por um `animation-delay` negativo) e o conteúdo novo espera escondido até a janela
  fechar. A cópia vive no `body`, fora do `@container` e dos seletores de ancestral — por isso só
  serve para skeletons. A
  entrada dos skeletons é armada num efeito de layout, depois que eles estão no DOM e antes do
  paint (nada aparece opaco num quadro antes de entrar). Uma tentativa anterior atrasava as
  respostas no cliente HTTP (`response-gate`) e foi removida: segurava também a busca e consultas
  de outras telas.

## Ajustes da revisão da Fase 1

- (a) **Switch com menos movimento**: a bolinha troca de lado sem deslizar; só a cor muda
  (`transition-move` vira `background-color` na variante `reduced-motion`), como diz o §5.
- (b) **Véu da folha e do painel lateral** sai com a duração e a curva da folha
  (`--animate-scrim-sheet-out`: `sheet-exit` 260ms, `drawer`), não mais em 130ms — o véu não
  some antes da folha. O véu do diálogo central segue em `dialog-exit`.
- (c) **Tooltip em `instant-open`**: o anterior fecha sem animação. O balão leva
  `data-slot="tooltip"` e o globals.css tira a animação dos que estão fechando enquanto houver um
  `instant-open` na página (`body:has(...)`); o Radix recebe o `animationcancel` e desmonta.
- (d) **Fechar no meio da entrada sem pulo** — avaliado e **mantido em keyframes**, por ora:
  - o `Presence` do Radix só adia a desmontagem por `animationend`/`animationcancel`; com
    `transition` + `data-state`/`@starting-style` o conteúdo desmontaria na hora (sem saída). Para
    usar transições seria preciso `forceMount` em todos os overlays e controlar a desmontagem à
    mão (o `transitionend` de cada um), além de reproduzir o foco preso/retorno que o Radix já faz;
  - o pulo só acontece se a pessoa fecha durante a entrada (≤ 260ms no diálogo, ≤ 420ms na folha)
    e é curto: a saída começa do estado final em vez do intermediário;
  - fica registrado como dívida para quando o Radix expuser saída por transição (ou ao trocar a
    base dos overlays). Onde o elemento é nosso e não do Radix (linha nova da lista), já usamos
    `@starting-style`, que é interrompível por natureza.
