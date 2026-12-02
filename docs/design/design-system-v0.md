# Design System v0 — Tinta & Papel

Direção aprovada pelo usuário em 24/11/2026: **Opção 1 — Tinta & Papel, v2**
([PDF](./opcoes/opcao-1-tinta-e-papel-v2.pdf)). Este documento registra cada decisão e **de onde
ela veio**. Valores: [`tokens.md`](./tokens.md) e `packages/tokens`. Princípios:
[`principios.md`](./principios.md). Sensação: [`moodboard.md`](./moodboard.md).

## Pesquisa (Fase 1)

Base: [11 best design system examples in 2026](https://designsystems.surf/articles/11-best-design-system-examples-in-2026).
Consultados nas fontes oficiais: Atlassian (tokens, elevação), IBM Carbon (camadas e contraste),
Fluent 2 (paletas), GOV.UK (estados de foco), Mozilla protocol-tokens (pacote npm), Salesforce
Lightning Kinetics (durações). **Não carregaram** (SPA/redirect) e foram usados de memória:
Material 3, Apple HIG, a página de escala tipográfica do Spectrum, o Theme Provider do Paste e o
conteúdo interno do Det Fælles Designsystem.

| Sistema              | O que adotamos                                                                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Atlassian            | Camadas primitivo → semântico, nomes `propriedade-papel`, escala de espaço `100`=8px, cores alpha via `color-mix`, sombra só no overlay do claro |
| IBM Carbon           | Elevação **por tom** no escuro (cada camada um passo mais clara), nada mais escuro que o fundo, foco ≥ 3:1, padrão de busca/filtros              |
| Material Design 3    | Cor de destaque escolhida pelo usuário e derivada com contraste garantido                                                                        |
| Fluent 2             | Separação neutros (papel/tinta) × compartilhadas (dinheiro, membros) × marca (destaque); marca com moderação                                     |
| Twilio Paste         | Tema exposto por variáveis + documentação de padrões (cabeçalho, busca, conta)                                                                   |
| Salesforce Lightning | Motion com propósito, durações curtas por tamanho do elemento                                                                                    |
| Adobe Spectrum       | Escala com passos maiores em títulos, corpo maior no mobile; voz direta                                                                          |
| Apple HIG            | Clareza e deferência ao conteúdo: o número antes da moldura                                                                                      |
| GOV.UK / Det Fælles  | Acessibilidade primeiro, linguagem simples, foco forte, estados de erro claros                                                                   |
| Mozilla Protocol     | Tokens como pacote versionado (`@repo/tokens`) consumido pelo app                                                                                |

## 1. Cor

| Decisão                                                                                                                                                                                                                                                          | Origem                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Duas famílias neutras com caráter: **papel** (OKLCH, matiz 85, croma baixo) e **tinta** (matiz 262). Claro = tinta sobre papel; escuro = papel sobre tinta.                                                                                                      | Moodboard editorial; Fluent 2 (paleta neutra como base)          |
| Cores definidas em **OKLCH** e emitidas como `oklch()`; croma reduzido até caber no sRGB.                                                                                                                                                                        | Material 3 (tons perceptuais); CSS Color 4                       |
| Semânticos de dinheiro: `positive` (receita), `negative` (despesa), `warning` (orçamento 80–100%). Sempre com sinal/ícone.                                                                                                                                       | WCAG 1.4.1; skill dataviz-financeiro                             |
| Destaque padrão **azul-tinta**; 6 presets (Azul-tinta, Petróleo, Musgo, Ameixa, Vinho, Grafite) via `deriveAccent`, que só ajusta L até ≥ 4.5:1 (texto sobre destaque e destaque sobre todas as superfícies).                                                    | Material 3 (cor dinâmica) com a garantia de contraste do GOV.UK  |
| Foco **fixo** (não segue o destaque): azul-tinta no claro, azul claro no escuro.                                                                                                                                                                                 | GOV.UK / Atlassian (foco consistente)                            |
| Membros do casal: **petróleo** (A) e **laranja-queimado** (B), fixos pela **ordem de entrada no casal**, iguais para os dois usuários, independentes do destaque.                                                                                                | Fluent 2 (cores "compartilhadas"); regra de produto do CLAUDE.md |
| Cores alpha por `color-mix`: hover, pressed, `accent-subtle`, `scrim`.                                                                                                                                                                                           | Atlassian (alpha colors)                                         |
| Paleta categórica de **16 cores** (Fase 5, opção C): as 8 do núcleo (≥ 3:1 em todas as superfícies; ΔE mínimo ≥ 0,12 típica e ≥ 0,08 com daltonismo) + 8 ampliadas (as 16 juntas: ≥ 0,08 / ≥ 0,05), mais a cor livre "Personalizada" ajustada por tema. Ver §17. | Skill dataviz; Okabe–Ito como inspiração; simulação Machado 2009 |

## 2. Tipografia

| Decisão                                                                                                                                                                                         | Origem                                              |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| **Fraunces Variable** (`@fontsource-variable/fraunces` 5.3.0) para manchete, título de página e título de bloco; eixo `opsz` (144 nas manchetes, 36 nos títulos). Itálico na marca e nas notas. | Moodboard editorial                                 |
| **Inter Variable** (`@fontsource-variable/inter` 5.3.0) para interface e **todos os números**, `tabular-nums`; `opsz` 32 nos KPIs (Inter Display).                                              | Spectrum (algarismos tabulares); HIG (legibilidade) |
| Serifa nunca em números, tabelas ou eixos.                                                                                                                                                      | Clareza (HIG)                                       |
| Escala com passos grandes em títulos (46 → 21) e corpo **maior no mobile** (16 vs 14). Ver `tokens.md`.                                                                                         | Spectrum (escala mobile/desktop)                    |
| Sobretítulos em caixa alta, 11px, `letter-spacing` 0,1em.                                                                                                                                       | Tradição editorial                                  |

## 3. Espaço e densidade

Base 8px com meio-passo de 4 (`--space-050`…`--space-1000`). Densidade **confortável**: respiro
generoso entre seções (24–48px), tabelas compactas (linhas de 40–44px). Gutter 16px no mobile e
48px no desktop; largura máxima 1440px. _Origem: Atlassian (escala), Carbon (densidade de
tabelas)._

## 4. Raios

Blocos **retos** (0) — a página é organizada por fios, não por cartões. Controles 4px; overlays
6px; folha mobile 12px no topo; avatar e botão da conta redondos. _Origem: moodboard editorial;
v2 aprovada._

## 5. Elevação

| Tema   | Como                                                                                                                                                                                                                                                                                                                                  | Origem     |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Claro  | Sem sombra nos blocos: régua de 2px + fios de 1px + `surface-sunken` para agrupar. **Sombra sutil só em overlays** (menu, busca, tooltip, widget sendo arrastado).                                                                                                                                                                    | Atlassian  |
| Escuro | **Blocos sem fundo, como no claro**: régua de 2px (`rule`) + fios de 1px. **Tom só no que flutua ou se toca, sem sombras**: 1 `surface` L20,5% (masthead) → 2 `surface-raised` L24,5% (botões, campos, busca) → 3 `surface-overlay` L29% + borda (menu, busca aberta, tooltip, folha, painel, diálogo). Nada mais escuro que o fundo. | IBM Carbon |

Redesenho premium, Fase 2 (decisão do usuário): no escuro os blocos **deixaram de ser cartões**
em `surface`. Painel, faixa de KPIs, topo e medidor do mês ficam no `bg` e se separam pela régua
e pelos fios, exatamente como no claro — a página continua sendo "uma página de jornal" nos dois
temas. Os overlays continuam com tom (é o que diz "isto está por cima").

## 6. Motion

Rápido onde o sistema responde, um pouco mais lento só onde explica algo (redesenho premium,
Fase 1 — [ADR 0026](../adr/0026-movimento.md); valores em [tokens.md](tokens.md#motion)).

- **Curvas**: `out` (0.23, 1, 0.32, 1) para entrar, sair e responder; `in-out` (0.77, 0, 0.175, 1)
  para o que se move na tela (thumb do switch, reordenar bloco); `drawer` (0.32, 0.72, 0, 1) para
  folha e painel; `gentle` (`ease`) para cor/fundo e toast. **Nunca ease-in.**
- **Durações**: clique 160 · hover/cor 150 · menu/select/popover/tooltip 180 (sai 130) · troca
  220 · indicador deslizante 240 · diálogo 260 (sai 130) · folha e painel 420 (saem 260) · toast
  400 (sai 200) · pulso do Skeleton 1200. Só para telas vistas raramente: revelação da marca 900
  (telas de entrada). **A saída é sempre mais curta que a entrada.**
- **Física**: botões, abas, segmentados e chips afundam para 0,97 no `:active` (células do
  calendário, 0,95); menus e tooltips nascem do gatilho (`transform-origin` do Radix) em escala
  0,97 + opacidade; o diálogo surge do centro em 0,96; nada nasce de `scale(0)`; o toast entra e
  sai pela borda onde mora. Só o primeiro tooltip espera e anima; os seguintes abrem na hora.
- **Não anima**: busca pelo teclado (`/`, Ctrl+K), números contando, gráficos se desenhando,
  parallax/cursor/rolagem sequestrada, linhas da lista no hover (só a cor muda). Nada de bounce.
- **Menos movimento** (`prefers-reduced-motion`): mais suave, não zero — overlays só em fade
  (até 200ms), sem deslocamento nem escala, sem afundar no clique, Skeleton parado.

_Origem: critério de Emil Kowalski (skills `emil-design-eng`/`review-animations`); antes,
Salesforce Lightning Kinetics (substituído em 2026-11-26)._

## 7. Iconografia

**lucide-react** (compatível com shadcn/ui), traço **1,5px**, 16–20px; só em navegação, ações e
estados — nunca decorando títulos. Ícone sozinho sempre com `aria-label` e tooltip. Fixar uma
versão com alguns dias de publicação (ex.: `1.77.0`) por causa da idade mínima de release do pnpm.
_Origem: moodboard (parcimônia); shadcn._

## 8. Dataviz

Segue a skill `dataviz-financeiro` (forma por pergunta, formatação pt-BR) com estas decisões:

- Paleta `--color-chart-1..16` (+ cor livre ajustada por tema, §17), cor fixa por categoria (id estável). Receita/gasto em gráficos de
  linha e fluxo usam `positive`/`negative`; saldo em linha na cor do texto.
- Grid só horizontal, em `border`; eixos em `--text-axis`, valores compactos (`R$ 12 mil`);
  rótulo direto no último ponto ("Recebido R$ 12,5 mil") em vez de legenda quando couber.
- Tooltip: `surface-overlay`, raio 6, título (mês/categoria) + valor + % do total; no claro
  com sombra do overlay, no escuro só tom.
- Barras horizontais de categoria com trilha `surface-sunken` (claro) / `surface-raised` (escuro).
- Orçamento: barra de progresso — até 80% em `accent`, 80–100% em `warning`, > 100% em
  `negative` com "▲ 130,3%" e "R$ 212,35 acima".
- Casal: barras agrupadas por pessoa com `member-a/b` + legenda com nome ("Você", "Laura").
- Estados: skeleton com a forma do gráfico; vazio com frase + ação; erro com "Tentar de novo".
- Todo gráfico: título, resumo textual (`aria-describedby`) e "ver tabela".

## 9. Acessibilidade (WCAG 2.2 AA)

- Contraste testado em `packages/tokens` (Vitest) para todos os pares da v2 nos dois temas e
  para os 6 presets de destaque (+ qualquer matiz).
- Foco: anel de 2px `--color-focus`, offset 2px, em tudo que é interativo (GOV.UK).
- Alvos ≥ 24×24px; 40px no mobile e no cabeçalho (botão da conta, ícones).
- Nunca só cor: sinal (+/−) ou seta em valores; nome junto da cor do membro; padrão de texto em
  estados de orçamento.
- Teclado completo: busca por `/` ou Ctrl+K; menus com setas, Esc devolve o foco; widgets
  arrastáveis também movem com teclado (WCAG 2.5.7).
- `prefers-reduced-motion` e `prefers-color-scheme` respeitados.

## 10. Voz e copy (pt-BR)

- Segunda pessoa, frases curtas, sem jargão: "Para onde foi o dinheiro", "Você guardou…".
- **Nome de quem está logado** (`display_name`), nunca fixo. Saudação por horário em
  `America/Sao_Paulo`: **Bom dia** 5h–11h59 · **Boa tarde** 12h–17h59 · **Boa noite** 18h–4h59.
- **Casal do ponto de vista de quem vê**: "Laura deve R$ 612,35 para você" / "Você deve
  R$ 612,35 para Sandro"; "Você" no lugar do próprio nome; "você pagou" / "Laura pagou".
- Valores `R$ 1.234,56`; despesas com `−` (sinal de menos real, U+2212); compacto em eixos
  (`R$ 1,2 mil`); percentual com 1 casa (`28,6%`), variação com sinal (`+4,2%`), pontos
  percentuais como `−5,5 p.p.`.
- Datas: `24 nov` · `novembro de 2026` · `nov/26`.
- Vazios convidam ("Lance seu primeiro gasto"); erros dizem o que houve e como resolver.
- _Origem: Spectrum (voz e copy), GOV.UK (linguagem simples), CLAUDE.md._

## 11. Padrões de tela

### Cabeçalho (Masthead / AppHeader)

Altura 64px; no escuro em `surface` (nível 1) com borda inferior. Da esquerda para a direita:
marca "Finanças" (Fraunces itálico) · navegação em texto (ativo sublinhado 2px) · **busca** ·
abas **Pessoal | Casal** (ativa sublinhada em `accent`) · botão **Lançar** (primário) · **conta**.

### Busca de lançamentos

- Campo editorial: só sublinhado, ícone de lupa, placeholder em Fraunces itálico "Buscar
  lançamentos", tecla `/` exibida. Abre por clique, `/` ou Ctrl+K.
- Foco: sublinhado 2px em `accent` + anel de foco; placeholder vira "Descrição, categoria ou
  valor".
- Resultados em overlay (`--size-overlay-search`, 420px), agrupados **Pessoal · N** e **Casal · N**; termo destacado com
  `accent-subtle`; item ativo com barra de 3px em `accent`; rodapé "Ver todos os N resultados" e
  dicas `↑ ↓ Enter Esc`. Resultados do casal mostram quem pagou.
- Sem resultados: "Nada encontrado para "…". Tente outro termo ou um valor, como 45,90."
- **Só procura** lançamentos existentes do usuário + casal (nunca os pessoais do outro membro);
  não cria, não interpreta frases, não sugere lançar (CLAUDE.md).
- ARIA: `role="combobox"` + `listbox`/`option`, `aria-activedescendant`.
- Mobile: ícone de lupa (40px) que expande para campo de largura total com voltar e limpar.

### Menu da conta

Botão: avatar com iniciais (fundo na cor do membro do usuário, texto `on-member`; fora de um casal, `member-a`) +
`display_name` + chevron. Abre overlay de `--size-overlay-menu` (360px — subiu de 340 na revisão da Fase 1 para os rótulos caberem numa linha) com:

1. cabeçalho: avatar, nome e e-mail;
2. **Preferências**: Tema (Claro | Escuro | Automático) e Cor de destaque (6 bolinhas, a
   escolhida com anel) + "Todas as preferências";
3. **Tokens do Claude e conectores** (contagem de ativos);
4. **Espaço do casal** ("com <nome>");
5. separador e **Sair** por último.

Teclado: Enter/Espaço abre, setas navegam, Esc fecha e devolve o foco. Mobile: avatar abre o
mesmo conteúdo numa **folha inferior** (Sheet) com `scrim`.

### Manchete com saudação

Sobretítulo "NOVEMBRO DE 2026 · PESSOAL" → manchete `--text-display` **"Boa tarde, <nome>"** →
frase-resposta `--text-lead` ("Você guardou **R$ 3.566,53** — **28,6%** do que recebeu.
Restaurantes passou do orçamento."). À direita: seletor de mês e "atualizado hoje, 09:12"
(Fraunces itálico). No casal: sobretítulo "BOA TARDE, SANDRO · NOVEMBRO DE 2026" + título
"Espaço do casal" + aviso de privacidade.

### KPIs

Faixa entre régua de 2px (topo) e fio (base), 4 colunas separadas por fios verticais (2 no
celular): sobretítulo, valor `--text-stat` tabular com centavos menores, variação com seta + cor
semântica + "vs out/26". Sem fundo nos dois temas. No painel pessoal (redesenho premium, Fase 2)
o saldo saiu da faixa e virou o número principal do topo (`--text-hero`); a faixa mostra Gasto,
Recebido, Taxa de poupança e Média por dia (variação vs o mês anterior **inteiro**, da API).

### Mobile (360px)

**Barra inferior fixa** (64px + safe-area, `surface`, fio no topo) com **Menu** (ghost, à esquerda)
e **Lançar** (primário, à direita, maior) — lançar é a ação principal e fica sempre ao alcance do
polegar; a folha "Menu" guarda só a navegação. Conteúdo com padding inferior igual à barra.

Topo: marca + lupa + avatar (40px). Saudação em itálico, abas Pessoal/Casal em largura total,
blocos empilhados, tabelas viram listas. Navegação secundária em folha inferior.

## 12. Componentes base para a Fase 1

Construir com shadcn/ui (Radix) adaptado aos tokens; cada um com story no Storybook (claro,
escuro, foco, estados). Prioridade: **P0** = necessário para a primeira tela; **P1** = logo em
seguida; **P2** = quando a feature pedir.

| #   | Componente                                             | Prio | Spec                                                                                                                                                                                                                                                                                                                                               |
| --- | ------------------------------------------------------ | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **MoneyText**                                          | P0   | Recebe **centavos** (`bigint`/`number`), formata `Intl` pt-BR BRL; `tabular-nums`; `sign`: `auto` (`−` U+2212 em despesa) \| `always` (`+`) \| `none`; `tone`: `neutral` \| `semantic` (positive/negative); `compact` para eixos; `aria-label` com valor por extenso quando abreviado.                                                             |
| 2   | **Button**                                             | P0   | Variantes `primary` (accent/accent-contrast, hover `accent-hover`), `secondary` (borda `border`, fundo `surface`; escuro `surface-raised`), `ghost` (hover `interaction-hover`), `danger` (negative). Alturas 32/36/40 (`--size-control-*`), raio 4, texto 13–14 600, ícone opcional à esquerda; estados hover/pressed/disabled/loading; foco 2px. |
| 3   | **IconButton**                                         | P0   | Quadrado 36 (desktop) / 40 (toque), ícone 18–20, `aria-label` obrigatório + Tooltip; variantes `ghost`/`secondary`.                                                                                                                                                                                                                                |
| 4   | **AppHeader (Masthead)**                               | P0   | Layout da seção 11; altura 64; responsivo (≥ 1024 completo; < 1024 marca + lupa + avatar e navegação em Sheet). Recebe `displayName`, `scope`, `onScopeChange`.                                                                                                                                                                                    |
| 5   | **ScopeTabs (SegmentedControl / Tabs Pessoal\|Casal)** | P0   | Radix Tabs; desktop: texto com sublinhado 2px em `accent` no ativo; mobile: segmentado em largura total (ativo `accent`/`accent-contrast`, raio 4). Ícone de pessoas em "Casal". Setas trocam.                                                                                                                                                     |
| 6   | **SearchField**                                        | P0   | Seção 11; atalho global `/` e Ctrl/⌘+K (ignorar quando o foco estiver em outro campo); `kbd` visível; combobox com resultados agrupados; debounce 200ms; estados fechado/foco/resultados/vazio/carregando/erro. Só busca — nada de criar.                                                                                                          |
| 7   | **AccountMenu (DropdownMenu)**                         | P0   | Seção 11; overlay `surface-overlay`, raio 6, `shadow-overlay` (claro) / borda (escuro); itens 40px; seções com sobretítulo; Tema como SegmentedControl pequeno; destaque como radiogroup de 6 swatches 20px com anel no ativo e nome em `aria-label`.                                                                                              |
| 8   | **SectionHeader**                                      | P0   | Régua 2px `rule` no topo, título `--text-section` (Fraunces), subtítulo `body-sm` `text-subtle`, ações à direita (legenda, "ver tabela", alça de arraste). `h2`/`h3` configurável.                                                                                                                                                                 |
| 9   | **KpiStat**                                            | P0   | Sobretítulo `overline`, valor via MoneyText `--text-kpi`, variação (seta lucide + % com sinal + cor semântica, "vs out/26"), `goodWhen: 'up' \| 'down'` define a cor; sparkline opcional; skeleton.                                                                                                                                                |
| 10  | **ChartFrame**                                         | P0   | Moldura de gráfico Recharts: SectionHeader + área + legenda + "ver tabela" (alterna para DataTable) + `aria-describedby` com resumo; estados `loading` (skeleton com a forma), `empty` (EmptyState), `error` (mensagem + "Tentar de novo"); tooltip padrão (seção 8); cores só por `var(--color-*)`.                                               |
| 11  | **Skeleton**                                           | P0   | Blocos em `surface-sunken` (claro) / `surface-raised` (escuro), pulso de opacidade 1,2s; sem animação com reduced-motion; formas: linha, KPI, barras, linha de gráfico.                                                                                                                                                                            |
| 12  | **EmptyState**                                         | P0   | Título curto (Fraunces `section`), frase de apoio, ação primária ("Lance seu primeiro gasto"); ícone opcional 24px em `text-subtle`.                                                                                                                                                                                                               |
| 13  | **DataTable compacta**                                 | P1   | Cabeçalho `overline` com fio; linhas 40–44px com fio 1px; valores à direita, MoneyText; descrição + categoria (bolinha `chart-N`) empilhadas; hover `interaction-hover`; vira lista no mobile; ordenação acessível (`aria-sort`).                                                                                                                  |
| 14  | **BudgetProgress (ProgressBar)**                       | P1   | Trilha 8px raio 2 (`surface-sunken`/`raised`), preenchimento `accent` < 80%, `warning` 80–100%, `negative` > 100%; linha superior nome + "R$ 912,35 de R$ 700,00"; inferior "▲ 130,3%" + "R$ 212,35 acima" / "restam R$ …"; `role="progressbar"` com `aria-valuetext`.                                                                             |
| 15  | **Select**                                             | P1   | Radix Select; gatilho 36/40px, borda `border`, raio 4; lista no overlay; busca interna se > 10 itens.                                                                                                                                                                                                                                              |
| 16  | **Tooltip**                                            | P1   | `surface-overlay`, raio 6, texto `body-sm`; abre em 150ms; nunca é o único lugar de uma informação.                                                                                                                                                                                                                                                |
| 17  | **Sheet (folha mobile)**                               | P1   | Radix Dialog ancorado embaixo; raio 12 no topo; alça 36×4; `scrim`; 250ms `enter`; foco preso; usado pela conta e navegação no mobile.                                                                                                                                                                                                             |
| 18  | **Dialog**                                             | P1   | Overlay centralizado, raio 6, título Fraunces `section`, ações à direita (primária por último); Esc fecha; `scrim`. Confirmações destrutivas com `danger`.                                                                                                                                                                                         |
| 19  | **Toast**                                              | P1   | Canto inferior (desktop) / topo (mobile); `surface-overlay`; ícone + texto + ação opcional ("Desfazer"); 5s, pausa no hover/foco; `role="status"`.                                                                                                                                                                                                 |
| 20  | **Badge**                                              | P2   | Pílula 20px, `body-sm` 600; tons `neutral` (`surface-sunken`), `accent` (`accent-subtle`), `positive`/`negative`/`warning` com texto na cor semântica sobre fundo `color-mix` 14%.                                                                                                                                                                 |
| 21  | **Avatar**                                             | P2   | Círculo 32/40, iniciais 600, fundo `member-a/b` conforme a ordem no casal, texto `on-member` (branco no claro, tinta no escuro — ≥ 4.5:1 testado).                                                                                                                                                                                                 |

Fora da Fase 1: grade de widgets arrastáveis (dnd-kit), Sankey de fluxo, comparativo _slope_.

## 13. Pendências

- `display_name` editável em Preferências (backend).
- ~~Revisar o croma do preset **Petróleo**~~ — resolvido na Fase 5 (escolha 3-2): "Petróleo profundo" (L 36% / 86%), afastado do `member-a` pela luminosidade (ΔE ≥ 0,12, inclusive com daltonismo). Detalhes em `tokens.md`. Referência: Material 3 (tom por luminosidade) + GOV.UK (contraste primeiro).
- Destaque não altera o foco (decisão consciente — reavaliar com o usuário se pedir).

## 14. Decisões da revisão da Fase 1 (24/11/2026)

- **Overlays com borda nos dois temas** (menu, busca, tooltip, select, toast): no claro o overlay
  (`#fffdfa`) quase não se separa do papel (`#f8f5ef`, ~1,04:1), então borda `border` + sombra
  sutil; no escuro, borda + tom (sem sombra). Coerente com a v2 aprovada.
- **"Lançar" no mobile** sai da folha "Menu" e vai para a barra inferior fixa (ver Mobile).
- **Grade da 2ª linha do dashboard**: em `wide` (≥ 1440) **4 / 5 / 3** (Fluxo / Maiores gastos /
  Orçamento); entre 1024 e 1439, Fluxo 6 + Orçamento 6 e Maiores gastos 12 abaixo. Na tabela, a
  descrição não quebra (trunca com `title`) e "Pagamento" só aparece em `wide`.
- **Sem flash de tema/destaque**: script inline no `<head>` aplica `data-theme` e o destaque
  salvos antes do primeiro paint (ver `review/fase-1/parecer.md`).

## 15. Decisões da revisão da Fase 2 (24/11/2026)

- **Borda de campo**: novo token `--color-border-input` (≥ 3:1, WCAG 1.4.11) para inputs, select,
  radios e segmentados; `--color-border` fica só para fios decorativos.
- **Copy neutra em gênero**: nada de "(a)". "Bem-vindo(a) de volta" → **"Que bom ver você de
  novo"**; "Como quer ser chamado(a)" → **"Como podemos te chamar?"**.
- **Frase da marca** (tela de entrada): **"Seu dinheiro e o do casal, contados com calma."**
  (sem o artigo, mais natural no pt-BR falado). Rodapé "Lance pelo Claude, acompanhe por aqui."
  mantido.
- **Nada de jargão interno na UI** ("Fase 3", "próxima fase"). Provisórios falam do produto:
  - EmptyState de gráfico ainda não construído: título **"Em breve por aqui"**, texto
    **"Assim que houver lançamentos, você vai ver <o que o bloco mostra> neste espaço."**
  - Manchete da Visão geral sem dados: **"Seu mês em números vai aparecer aqui."**
  - Toast de "Lançar" provisório: título **"Lançar por aqui chega em breve"**, texto **"Por
    enquanto, lance pelo Claude — por exemplo: “gastei 45 no iFood ontem”."**
- **Rate limit** é bloqueio temporário, não erro do usuário: FormAlert em tom `warning`.

## 16. Decisões da revisão das Fases 3 e 4 (24/11/2026)

- **Cores de categoria (8 cores, N categorias).** A paleta tem 8 cores e o app tem mais categorias.
  Regras:
  1. **Num mesmo gráfico ou lista, duas categorias nunca dividem a cor.** A de menor valor
     (ou a que aparece depois) é desenhada **vazada** em `--color-chart-other`, com o rótulo ao lado.
  2. O seed atribui as 8 cores às categorias de despesa mais comuns (Moradia, Mercado,
     Restaurantes e delivery, Transporte, Saúde, Lazer, Assinaturas, Outros). As demais nascem
     sem cor própria; o usuário pode escolher uma em Categorias.
  3. Categorias de **receita** não usam a paleta: bolinha em `--color-positive`. Em gráfico de
     receita, cada categoria usa a paleta normalmente.
- **Meses sem dados não são zero.** Evolução, Fluxo de caixa e "Quem pagou" começam no primeiro
  mês com lançamento (ou no mês em que o casal foi criado). Com menos de 2 meses, mostrar o
  estado "A evolução aparece a partir do segundo mês" no lugar da linha.
- **Casal · Por categoria = barras empilhadas por pessoa** (parte do total, ordenadas pelo total;
  segmento A depois B, 2px de vão, total à direita; valores por pessoa na dica e em "ver
  tabela"). **Quem pagou, mês a mês = barras agrupadas** (comparar as duas pessoas no tempo).
- **Interruptor do consolidado** ("Com a minha parte do casal") fica **ao lado da manchete,
  junto do seletor de mês**: é um filtro da página inteira, como o período. Ligado, **tudo** muda
  junto: rótulos dos KPIs e a frase-resposta ("Com a sua parte do casal, sobraram R$ …").
- **Parcelas futuras em "Todo o período"**: ficam no topo, numa seção própria **"Próximas
  parcelas"**, recolhida por padrão com contagem e soma ("4 parcelas · R$ 938,70"). O histórico
  vem logo abaixo, do mais recente ao mais antigo, começando hoje.
- **Consentimento OAuth (/autorizar)**: o título e o texto usam o **nome informado pelo
  aplicativo** ("Conectar <cliente> ao Finanças"; "Um aplicativo" se não houver nome) e nunca
  afirmam "Claude" quando não for verificado. Permissões têm os mesmos nomes e descrições em
  /autorizar e em Tokens: **"Só consultar"** e **"Consultar e lançar"**.

## 17. Cores das categorias — Fase 5, opção C (25/11/2026, aprovada pelo usuário)

Pedido do usuário: toda categoria de despesa padrão com cor (menos "Outros") e mais opções de
cor ao editar. Escolha: **16 cores prontas + "Personalizada"** (cor livre) como última opção.

- **Paleta** (`packages/tokens`: `categorical`, `categoryColorNames`): 1 Azul · 2 Ocre · 3 Verde ·
  4 Vinho · 5 Mostarda · 6 Roxo · 7 Cinza · 8 Marrom · 9 Framboesa · 10 Bronze · 11 Oliva ·
  12 Esmeralda · 13 Turquesa · 14 Anil · 15 Lavanda · 16 Amora. As 8 primeiras são as de antes,
  com ajuste fino só de luminosidade (claro: Mostarda e Cinza, que tinham 2,85:1 no fundo da
  página; escuro: Roxo e Marrom, que tinham 2,6–2,8:1 na janela). Agora todas ficam ≥ 3:1 contra
  `bg`, `surface`, `surface-raised` e `surface-overlay`. As 8 novas foram buscadas mantendo as 8
  fixas (`docs/design/opcoes/tools/cores-categorias.mjs`, `SEED=555`): mesma matiz nos dois
  temas, longe do cinza "Sem cor" e do verde/vermelho de dinheiro.
- **Limite real**: com 16 cores a pior dupla cai para ΔE ≈ 0,09 (visão típica) e ≈ 0,05 (com
  daltonismo), contra 0,133 / 0,086 das 8. Por isso a cor **nunca anda sozinha**: o nome da
  categoria está sempre ao lado (legenda, rótulo da barra, lista). A regra de repetição (§16,
  segunda categoria com a mesma cor fica vazada) continua, e a de "Mais N categorias" também.
- **Categorias padrão**: Moradia 1, Mercado 2, Restaurantes e delivery 3, Transporte 4, Saúde 5,
  Lazer 6, Assinaturas 7, Contas da casa 8, **Pets 10 (Bronze), Compras 11 (Oliva), Viagem 12
  (Esmeralda), Educação 14 (Anil), Presentes 16 (Amora)**: o conjunto de 5 que dá a maior
  distância mínima entre as 13 em uso. **Outros** e **Outras receitas** ficam neutras (vazadas).
  Receitas: Salário 1, Freelance 2, Rendimentos 3, Reembolso 4. Livres para categorias novas:
  Framboesa, Turquesa e Lavanda (ou repetir uma cor, ou Personalizada).
- **Personalizada** (cor livre): guarda-se o hex escolhido (`#rrggbb`); a cor de cada tema é
  derivada na hora de desenhar com `deriveCategoryColor`, que mantém a matiz e só ajusta a
  luminosidade até ≥ 3:1 em todas as superfícies (mesma ideia do `deriveAccent`). No CSS,
  `customCategoryColorCss(hex)` devolve `light-dark(…, …)`, que funciona porque cada tema declara
  `color-scheme`.
- **Avisos** (`categoryColorWarnings` + `categoryColorWarningText`), que **não impedem salvar**
  (decisão do usuário): tom ajustado num tema ("Escurecemos um pouco o tom para ele aparecer bem
  no tema claro."), quase cinza ("Essa cor é quase cinza e pode ser confundida com “Sem cor”."),
  muito parecida com outra categoria ("Muito parecida com Moradia: nos gráficos as duas podem se
  confundir." / "Para quem tem daltonismo, fica muito parecida com Moradia."). Limiares: ΔE 0,06
  (típica) e 0,04 (com daltonismo), abaixo da pior dupla da paleta; cores prontas nunca disparam
  o aviso entre si.
- **Seletor "Cor nos gráficos"**: 16 amostras (alvo ≥ 40px), depois "Sem cor" e, por último,
  "Personalizada" (abre o `<input type="color">` nativo, acessível por teclado). Mostrar o **nome
  da cor escolhida em texto** ("Cor: Anil") e a prévia nos dois temas; avisos numa região
  `aria-live="polite"`.
- **Cor repetida avisa também** (revisão de 25/11/2026): escolher uma cor (pronta ou a mesma cor
  livre) que outra categoria do mesmo tipo e contexto já usa mostra, na mesma região de avisos e
  sem bloquear: **"Mercado já usa Ocre. Quando aparecem no mesmo gráfico ou lista, só uma fica
  colorida; a outra fica vazada (sem cor). Ainda livres: Turquesa, Lavanda e Framboesa."** As
  amostras já usadas levam um **ponto no meio** na cor da janela (`surface-overlay`; toda cor
  pronta tem ≥ 3:1 contra ela), descrição acessível "Já usada por Mercado" e dica no rodapé
  ("Cores com um ponto no meio já são de outra categoria."). Ordem de exibição: por matiz
  (quentes em cima, frias embaixo, Cinza por último) — o índice salvo não muda.

_Origem: Material 3 (cor dinâmica derivada), GOV.UK (acessibilidade primeiro: contraste garantido
e nunca só cor), Atlassian (nomenclatura de tokens), skill `dataviz-financeiro` (cor fixa por
categoria, por id estável)._

## 18. Parcelas e meses futuros — Fase 6 (25/11/2026, escolhas 1A · 2A · 3G1 · 4B · 5C · 6L2)

Fonte: `fase6-parcelas.pdf` (PDF de opções fora do repositório; aprovado pelo usuário). Parecer da revisão em
`docs/design/review/fase-6/parecer.md`.

- **Token `--size-overlay-panel` = 560px**: painel lateral (ex.: "Compra parcelada"), da família
  `--size-overlay-*`; do tablet para cima. No celular o mesmo conteúdo abre em **folha
  inferior**. No escuro, elevação por cor de superfície (Carbon), sem sombra. Foco vai ao título;
  Esc fecha e devolve o foco a quem abriu.
- **Mês futuro nos gráficos (G1)**: faixa de fundo (`surface-sunken` no claro, `surface-raised` no
  escuro), linha "hoje" (`text-subtle`, tracejado 2–3), gasto futuro em **linha tracejada com
  ponto vazado** ("Gasto lançado") e barras **hachuradas** (contorno + listras a 45° na cor da
  série, nunca cor nova). Recebido e saldo param em hoje. O texto "meses futuros: só o que já
  foi lançado" só aparece dentro do gráfico com faixa ≥ 220px; a legenda abaixo sempre o diz.
  Tabela alternativa marca "(já lançado)". Resumo acessível: "Novembro é o mês atual; dezembro a
  fevereiro mostram só o que já foi lançado."
- **KPIs num mês futuro (2A)**: "—" com o motivo numa linha (nunca saldo negativo inventado);
  "Gasto" vira "Já lançado", sem variação. "Recebido" mostra o valor só se houver receita lançada.
- **Compacto abaixo de R$ 1.000**: reais inteiros ("R$ 313"), nunca "R$ 312,9"; de R$ 1.000 para
  cima segue "R$ 1,2 mil" / "R$ 3,4 mi".
- **Estado de parcela**: ícone + texto (**passou**, **hoje**, **próxima**, **a vencer**) — "passou",
  não "paga" (o app não controla fatura). Parcela aberta: barra de 3px em `accent` + selo
  "aberta"; a coluna de valores nunca muda de posição.
- **Filtro "Só parcelados" (5C)**: pílula de alternar (`aria-pressed`), ligada = preenchida + ✓.

_Origem: Carbon (elevação por cor no escuro; painel lateral), Fluent 2 (Drawer/Sheet), GOV.UK
(não informar só por cor; linguagem simples), skill `dataviz-financeiro` (tracejado/hachura para
valores não realizados, mesma escala para todos os meses)._

## 19. O painel no primeiro mês — Fase 7, opção A "Mês em foco" (25/11/2026)

Fonte: `fase7-painel-primeiro-mes.pdf` (PDF de opções fora do repositório). O usuário escolheu a opção A, o
casal completo, estimativa só a partir do dia 5, aviso com margem de 5 p.p., e Fluxo e Maiores
gastos ocultos no padrão. Parecer em `docs/design/review/fase-7/parecer.md`.

- **Régua do mês** (cabeçalho, não é bloco móvel — **substituída pelo medidor do mês** no
  redesenho premium, Fase 2: uma barra com "% do que entrou já saiu", a marca "hoje · dia N", a
  escala de dias embaixo, o status e "atualizado hoje, HH:MM"; mesma regra e mesmos dados da
  API): duas barras na mesma escala ("Já saiu X% do
  que entrou" e "dia N de M"), com um tracejado onde estaria o ritmo do calendário. "Na frente
  do calendário" usa o ícone de atenção (`--color-warning`) e texto neutro; nunca vermelho.
  Some quando "Com a minha parte do casal" está ligado: a régua é do pessoal, e mostrá-la ao
  lado de KPIs consolidados misturaria bases.
- **Estimativa nunca parece fato**: tracejado + ponto vazado + a palavra "estimativa". Fica fora
  de KPIs, totais e manchete, e só aparece no mês em andamento a partir do 5º dia.
- **Calendário** com `--color-seq-1..4` (ver `tokens.md`), valor escrito, hoje com contorno,
  dias que não chegaram tracejados. É uma grade ARIA com setas, Home/End, e cada dia anunciado
  com data e valor.
- **Barras muito altas** (salário) nas Semanas: cortadas no topo com o valor e "↑" escritos,
  para não achatar as despesas. O valor exato fica no tooltip e em "ver tabela".
- **Rótulos de gráfico com halo** (`chart-label-halo`): contorno da cor do fundo sob o texto,
  para os rótulos não se perderem quando cruzam linhas ("hoje", "Entrou").
- **Blocos novos** para quem já tinha arrumado o painel: entram no fim, visíveis, com o selo
  "Novo" (`Badge`), e um aviso com "Arrumar o painel" e "Entendi". O selo some ao dispensar ou ao
  salvar o painel.
- **Layout padrão revisto (29/11/2026, aprovado pelo usuário)**: cada linha responde a uma
  pergunta, do mais urgente ao contexto. Pessoal: Resumo · Ritmo M + Para onde foi P · Orçamento
  M + Previsto do mês P · Dias, Lançamentos recentes e Gastos por banco P · Evolução M + Próximas
  parcelas P. Casal: Resumo · Ritmo + Por categoria · Últimas despesas + Dias · Previsto +
  Acertos · Quem pagou (Inteira, série no tempo). **Destaques** passa a vir oculto (repetia a
  média do Resumo, a estimativa do Ritmo e a 1ª categoria). Regra para blocos futuros: juntar na
  mesma linha blocos de altura parecida, e séries no tempo pedem largura. Antes/depois nas
  capturas de revisão (fora do git; o `layout-padrao-capturas` saiu com elas).

_Origem: GOV.UK (não informar só por cor; linguagem simples), Carbon (escala sequencial e
elevação por cor no escuro), Material 3 (escala derivada da cor dinâmica), skill
`dataviz-financeiro` (estimativa marcada, mesma escala, tabela alternativa)._

## 20. Marca: ícone do app — opção B (25/11/2026, escolhida pelo usuário)

Fonte: `icone-do-app.pdf` (PDF de opções fora do repositório). "F" itálico cor de papel (`#fdfcf8`) sobre
Azul-tinta (`#1e5099`, o destaque padrão do tema claro).

- **Cor fixa**: o ícone não acompanha a cor de destaque escolhida pela pessoa (o navegador e o
  celular guardam a imagem; no atalho ela é copiada na hora em que é criado).
- **Dois desenhos**: 16 px na grade de pixels (favicon.svg e favicon.ico 16 + 32) e o desenho
  grande para 180/192/512 (fundo cheio no `apple-touch-icon`, cantos arredondados no "any",
  desenho a 78% na zona segura do "maskable").
- **Fontes**: `docs/design/opcoes/src/icone/opcao-b-{favicon,apple,grande,maskable}.svg`.
  Os arquivos em `apps/web/public/` (favicon.svg/.ico, apple-touch-icon.png, icon-192/512.png,
  icon-maskable-512.png, manifest.webmanifest) são **gerados** — não editar à mão.
- **Regerar**: `pnpm --filter @repo/web icons` (script `scripts/gen-icons.mjs`; rasteriza com o
  Edge via Playwright, monta o .ico sem dependência e lê `--color-bg` de
  `packages/tokens/dist/tokens.css` para as cores do manifest). Se `--color-bg` mudar, atualize
  também os `<meta name="theme-color">` do `apps/web/index.html` (o script imprime os valores).
- **Manifest**: nome e nome curto "Finanças", `pt-BR`, `standalone`, `theme_color` e
  `background_color` = papel (`--color-bg` claro). `theme-color` no HTML: papel no claro, tinta
  (`--color-bg` escuro) no escuro, por `prefers-color-scheme`. Limite conhecido: segue o tema
  do sistema, não a escolha manual em Preferências (sincronizar exigiria mexer no script
  anti-flash e no hash do CSP — fica para depois, se incomodar).
- **Prova**: folha de revisão (fora do git; 16/32 ampliados, cantos, zona segura do
  maskable e a aba do navegador claro/escuro).

## 21. Redesenho premium — Fase 3, demais telas (26/11/2026)

Revisão do designer em 26/11/2026 (capturas de revisão fora do git). Movimento
detalhado no [ADR 0026](../adr/0026-movimento.md#fase-3-demais-telas--o-que-entrou).

- **Indicador deslizante** (aba ativa do menu em `rule`, Pessoal/Casal em `accent`, pílula do
  segmentado): `indicator` 240ms `in-out`, não anima ao carregar, troca na hora com menos
  movimento. _Origem: Emil Kowalski (movimento na tela = in-out, < 300ms); Apple HIG
  (segmented control)._
- **Filtro segmentado** (`SegmentedFilter`): botões `aria-pressed` num `group` com nome; o ativo
  tem texto `text`, pílula com contorno `border-input` (≥ 3:1) — nunca só o fundo. Para escolha
  dentro de formulário, `ChoiceGroup` (rádios). Um único estilo de segmentado por tela.
  _Origem: Spectrum (Action group), WCAG 1.4.11._
- **Tipo `masthead`**: só a marca "Finanças" nas telas de entrada (Fraunces itálica, fluida pelo
  contêiner). Nunca número nem título de página. O `h1` da tela continua sendo o título do
  formulário. _Origem: protótipo premium; GOV.UK (um `h1` por página)._
- **Avisos de formulário sem fundo** (`FormAlert`): fio vertical na cor do tom + ícone + título em
  `text` semibold; erro recebe foco e é anunciado (`role="alert"`). Título fica em `text` (texto
  longo em vermelho cansa a leitura); a cor do tom vai no fio e no ícone (≥ 3:1 nos dois temas:
  `negative` 6,0:1 claro / 7,6:1 escuro sobre o papel). _Origem: GOV.UK Error summary (foco e
  posição no topo), Carbon Inline notification (fio + ícone)._
- **Erro ao carregar** (`LoadError`): frase + "Tentar de novo", direto no papel, como os vazios.
  Precisa de um sinal além do texto para não se confundir com um estado vazio (ícone de alerta
  em `negative`). _Origem: GOV.UK (erro claro), skill `dataviz-financeiro` (erro com retry)._
- **Skeleton com tempo mínimo**: quem aparece depois de 300ms fica pelo menos 300ms (evita o
  piscar). O tempo mínimo é decidido na **camada de exibição** das consultas da troca de mês,
  nunca atrasando respostas de outras telas ou da busca. _Origem: padrão "delay + duração
  mínima" de indicadores de carregamento (Material, Carbon Loading)._

## 22. Banco nos lançamentos — cores das marcas (28/11/2026, decisão do usuário)

Fonte: `opcoes-banco.pdf` (PDF de opções fora do repositório; p. 2 = proposta original sem cor de marca; p. 3 =
cores aprovadas). Escolhas do usuário: bloco **opção A** (barras horizontais ordenadas),
formulário **F1** (quatro botões, nenhum marcado), banco **só em lançamentos pessoais**, e as
**cores das marcas** nas barras. Busca reproduzível em `docs/design/opcoes/tools/cores-bancos.mjs`.

| Token                   | Claro                          | Escuro                           | Marca original |
| ----------------------- | ------------------------------ | -------------------------------- | -------------- |
| `--color-bank-bradesco` | #d7253a · oklch(57% 0.21 22)   | #dd3241 · oklch(59% 0.205 22)    | #cc092f        |
| `--color-bank-itau`     | #d37438 · oklch(65.5% 0.14 50) | #e76e08 · oklch(67% 0.175 50)    | #ec7000        |
| `--color-bank-nubank`   | #820ccf · oklch(49% 0.25 304)  | #a23ff6 · oklch(59.5% 0.255 304) | #820ad1        |
| `--color-bank-other`    | #555b66 (= `text-subtle`)      | #afaaa0 (= `text-subtle`)        | —              |

- **Como foram achadas**: busca em OKLCH perto da matiz de cada marca (±12°; Itaú só de −3° a
  +12° para não virar coral), minimizando a distância à cor da marca, com restrições: ≥ 3:1
  contra `bg`/`surface`/`raised`/`overlay` (WCAG 1.4.11); longe das cores com significado pelo
  limite de "parecidas" do app (ΔE OKLab ≥ 0,06 típica e ≥ 0,04 com protanopia/deuteranopia,
  §17) — e com folga contra o **vermelho de despesa** (≥ 0,08 / 0,045); bancos entre si ≥ 0,12
  típica e ≥ 0,06 com daltonismo. Testado em `packages/tokens/src/tokens.test.ts`.
- **Medidas** (claro · escuro; típica/protan./deutan.): Bradesco × `negative` 0,081/0,047/0,072 ·
  0,155/0,184/0,136; Itaú × `warning` 0,072/0,040/0,057 · 0,158/0,173/0,124; Nubank × Lazer
  (Roxo) 0,156/0,153/0,146 · 0,068/0,059/0,064. Contraste mínimo nas superfícies: Bradesco
  4,58 · 3,08; Itaú 3,05 · 4,44; Nubank 6,65 · 3,06. Distância à marca: 0,034/0,047/0,003
  (claro) e 0,055/0,011/0,104 (escuro — o Nubank clareia para passar 3:1 no fundo escuro).
- **Itaú × cor da Laura** (`member-b`) fica a 0,075 (claro) e 0,099 (escuro): aceito porque
  **nunca aparecem na mesma tela** — o banco só existe no pessoal e as cores de membro só no
  espaço do casal.
- **Mitigações (regra de uso)**: a cor do banco aparece **só** na barra e no marcador quadrado
  do bloco "Gastos por banco"; nunca em texto, valores (`MoneyText` neutro), selos, fundos ou na
  lista de lançamentos (lá o banco é texto, "Nubank · Crédito"). O **nome está sempre escrito**
  ao lado da barra. "Outros" usa `bank-other` (cinza, barra cheia) e "Sem banco" a barra vazada
  tracejada em `text-subtle` — os dois neutros, para a cor ficar só com quem é marca. Sem
  logotipos.
- **Só pessoal**: o banco não existe no casal. O bloco aparece só no contexto pessoal, sempre
  com gastos pessoais — com "Com a minha parte do casal" ligado, ele continua pessoal e mostra
  "Só gastos pessoais" no subtítulo.

_Origem: Material 3 (cor ajustada por tema mantendo a matiz), WCAG 1.4.1/1.4.11 e GOV.UK (nunca
só cor; contraste de gráficos), Fluent 2 (cores "compartilhadas" com papel fixo), simulação
Machado 2009 (daltonismo), skill `dataviz-financeiro`._

## 23. Gastos recorrentes e edição de parcelas (28–29/11/2026)

### 23.1 Editar parcela: "Aplicar as alterações em" (PR #19 do repositório original, 28/11/2026)

- Ao editar uma parcela, o formulário mostra **"Aplicar as alterações em"** com três cartões
  (`ChoiceGroup` `variant="cards"`, `grid-3`): **Só esta parcela** (padrão), **Esta e as
  próximas** e **Todas as parcelas da compra**, cada um com a faixa de parcelas na dica
  ("Parcelas 3 a 10."). Mesmo vocabulário da exclusão de parcela (§18), para o usuário
  reconhecer o padrão.
- **Valor, data e tipo mudam só na parcela** (regra do servidor): ao mexer num deles, as opções
  em lote ficam desabilitadas e a dica diz "Valor, data e tipo mudam só nesta parcela." — a
  opção some do caminho em vez de virar erro ao salvar. Nas outras, a dica lista o que muda em
  lote (categoria, descrição, forma de pagamento e banco/quem pagou).
- O botão diz o que vai acontecer: **"Salvar parcelas"** em lote, **"Salvar alterações"** numa
  só (inclusive "Esta e as próximas" na última parcela).
- _Origem: GOV.UK (radios com dica; prevenir erro em vez de explicar depois), Spectrum (rótulo
  de ação com o verbo e o objeto), Atlassian (confirmação proporcional ao alcance)._

### 23.2 Recorrentes (29/11/2026 — escolhas do `opcoes-recorrentes.pdf`, delegadas ao designer)

Fonte: `opcoes-recorrentes.pdf` (PDF de opções fora do repositório).
Capturas aprovadas: 24 (1440 claro e 360 escuro), refeitas pelo `recorrentes-capturas` (fora
do git). Regras do
produto no [ADR 0027](../adr/0027-recorrentes.md).

- **N2 — aba dentro de Lançamentos** (`/lancamentos/recorrentes`): abas "Lançamentos ·
  Recorrentes" com o mesmo sublinhado `rule` das abas da página; respeita Pessoal/Casal do
  cabeçalho. Não vira item novo no menu principal (é um jeito de lançar, não uma área). Topo em
  `KpiStrip`: **"Por mês"** (no casal "Por mês, no casal" + "Sua metade: R$ X · N ativos", valor
  da API — o front não calcula dinheiro) e **"Próximo lançamento"** (valor + "Descrição · 10/12 ·
  você paga"). Lista: descrição + categoria, "Todo dia N / Próximo: dd/mm", banco/forma (no
  casal "Você paga"/"Laura paga" com o ponto na cor do membro e o nome escrito), valor "por mês".
  Cancelados num grupo recolhido abaixo. Vazio ensina com uma frase do Claude.
- **M1 — selo "↻ Recorrente"** na lista de lançamentos (`Badge` neutro + ícone `Repeat`): nunca
  cor própria — recorrente não é categoria nem estado financeiro. No editor de um gerado, quadro
  com fio (`border`) "Gerado pelo recorrente Netflix (todo dia 12). Mudar aqui altera só este
  mês. Para mudar os próximos, edite o recorrente." + botão secundário "Editar o recorrente".
- **"Ver lançamentos"** do recorrente abre Lançamentos filtrado por ele, com o aviso de filtro
  ativo no padrão do `FormAlert` neutro (fio `accent` + ícone): "Gerados por Spotify · Limpar".
- **Formulário** = o de lançar **sem "Tipo" e sem "Parcelas"**, com aviso no topo do que entra
  ("Como aluguel, assinaturas e mensalidades. Contas que mudam de valor (luz, água, gás) e
  receitas continuam sendo lançadas uma a uma."). Banco obrigatório só no pessoal; no casal,
  "Quem paga" é só leitura ("Você") com a explicação. "Dia da cobrança" com prefixo "Todo dia";
  29–31 avisam "Em meses mais curtos, no último dia." Início no passado: "Meses que já passaram
  não são lançados." Na edição, Pessoal/Casal fica travado ("Para mudar de lugar, cancele este e
  crie outro.").
- **Prévia das datas** (texto, sem calendário): vem da API (`POST /api/recurring/preview`, as
  mesmas funções do salvar), nunca calculada no front. Frases: "Próximos lançamentos: 20/11/2026,
  20/12/2026 e 20/01/2027."; antes, se for o caso, **"O primeiro sai hoje, assim que criar."**
  (criar) / **"O deste mês sai assim que salvar."** (editar o dia) / "O primeiro lançamento será
  em …" (início no passado). Mudar o valor: **"O novo valor vale a partir do próximo lançamento, em
  dd/mm/aaaa."** (junto do campo); mudar o dia: "O novo dia vale a partir do próximo lançamento
  ainda não feito." + a prévia; outros campos: "As mudanças valem a partir do próximo
  lançamento, em …". Sempre com quantos já foram feitos (esses não mudam).
- **Atalho no "Lançar"**: em despesa à vista, linha discreta "Repete todo mês com o mesmo valor?
  Criar como recorrente" que leva o que já foi preenchido para o formulário do recorrente.
- **Cancelar** é confirmação com consequência escrita ("Cancelar o recorrente Netflix?" — para a
  partir de quando, e "Os lançamentos já feitos continuam."); botões sem a palavra solta
  "Cancelar": **"Manter recorrente"** (foco inicial) e **"Cancelar recorrente"** (`negative`).
  Cancelado é definitivo (sem reativar).
- **Tipografia**: o "·" das linhas de apoio fica no fim da linha, nunca abrindo a seguinte (no
  360 o valor de "Sua metade" não quebra).
- Nenhum token novo: tudo com `Badge`, `KpiStrip`, `ChoiceGroup`, `FormAlert` e as cores de
  membro existentes.

_Origem: Material 3 (aba para variações da mesma coleção), GOV.UK (dizer o que acontece antes
de agir; botões com verbo + objeto), Atlassian (diálogo de ação destrutiva com saída segura em
foco), Spectrum (voz e copy diretas), skill `dataviz-financeiro` (rótulo sempre junto da cor)._

**Revisão 2026-12-01 — receita recorrente (só pessoal; ADR 0027).** A página passa a se chamar
**"Recorrentes"**. O formulário ganha **"Tipo" (Despesa | Receita) ao lado de "Onde lançar"**,
como no Lançar, só no pessoal; na edição o tipo não escolhido fica desabilitado com "Para mudar o
tipo, cancele este e crie outro.". Em receita: "Dia do recebimento", placeholder "Ex.: Salário,
Aluguel recebido" e dica do banco "Banco da conta onde o dinheiro entra.". Na lista, **só a receita
leva "+" e `positive`** (despesa segue neutra, sem sinal — é o padrão da página); cancelada fica
`text-subtle` mas **mantém o "+"** (o sinal, não a cor, carrega o tipo). Com receita ativa, a faixa
de KPIs vira "Gastos por mês · Receitas por mês (neutro) · Próximo lançamento"; abaixo do
desktop, o 3º tile ocupa as duas colunas (nada de tile órfão) e, se o próximo for receita, a
linha de apoio diz "receita". O atalho "Criar como recorrente" do Lançar vale também para receita
pessoal. Nenhum token novo.

### 23.3 Bloco "Previsto do mês" (29/11/2026 — decisão do usuário; era o P1 do `opcoes-recorrentes`)

Entra no painel **pessoal** e no do **casal**. Diz o que dos recorrentes ainda vai cair no mês
escolhido e como o mês termina com eles. Dados prontos de `GET /api/dashboard/recurring-forecast`
(o front não soma nem calcula datas). **O previsto não entra em nenhum outro total**: KPIs,
manchete, medidor do mês, gráficos e orçamento continuam só com o que foi lançado.

- **Ids e tamanhos**: `recurring-forecast` (pessoal: `sm`/`md`/`lg`, padrão **`sm`**) e
  `household-recurring-forecast` (casal: `md`/`lg`, padrão **`md`**). Nome no "Editar painel":
  "Previsto do mês" — "Recorrentes que ainda vão cair no mês e como ele termina com eles."
- **Posição no layout padrão** (revista em 2026-11-29, ADR 0025): pessoal, ao lado do
  Orçamento x realizado (linha "o que ainda pode ou vai sair"); casal, ao lado dos Acertos. Quem já arrumou o
  painel recebe o bloco no fim, visível, com o selo "Novo" (§19, `newWidgetIds`).
- **Anatomia** (`SectionBlock`): título **"Previsto do mês"**; subtítulo "Recorrentes que ainda
  vão cair em novembro" (mês futuro: "Recorrentes previstos para fevereiro"). Dois totais num
  `dl` lado a lado (`grid-cols-2` com contêiner ≥ 384px; abaixo disso, um embaixo do outro):
  1. **"Ainda vai cair"** → `R$ X` (soma dos itens);
  2. **"Fim do mês com os recorrentes"** → `R$ Y`, com a conta escrita embaixo em
     `text-subtle`: "Gasto até agora R$ A + R$ X" (mês futuro: "Já lançado R$ A + R$ X").
     Valores em `MoneyText` **neutro** (cor de texto, como os KPIs; nunca `negative`), tipo
     `kpi-sm`, `tabular-nums`, nunca quebram. Não é estimativa: sem tracejado e sem a palavra
     "estimativa" — os valores são fixos; o que o distingue do lançado é o rótulo.
- **Lista** abaixo dos totais, por data: "30 nov" · descrição (1 linha, reticências; nome
  completo no `title`) com meta em `text-subtle` (pessoal: "Itaú · Pix"; casal: ponto na cor do
  membro + "Você paga"/"Laura paga") · valor à direita. Cobrança de hoje ainda não lançada
  aparece como **"hoje"**. Até **3** itens no `sm` e **5** no `md`/`lg`; o resto vira uma linha
  "e mais N · R$ Z". Rodapé (`BlockFooter`): "ver recorrentes" → `/lancamentos/recorrentes` no
  mesmo escopo. As linhas da lista do bloco continuam só leitura; o que abre é a **conta
  completa** (abaixo): os dois totais e a linha "e mais N · R$ Z" (revisto em 29/11/2026).
- **Casal**: totais e itens pelo valor cheio do casal; embaixo de cada total, "Sua metade:
  R$ x" (da API, centavo ímpar com quem criou o recorrente — ADR 0027 §11). "Gasto até agora" =
  despesas do casal no mês. Só dados do endpoint do casal.
- **Consolidado** ("Com a minha parte do casal" ligado) — **revisto em 29/11/2026**, decidido
  com o usuário na implementação: o bloco pede `consolidated=true`, o subtítulo vira **"Com a sua
  parte do casal"** e os recorrentes do casal entram na lista e nos totais **pela sua parte**
  (`yourShareCents` da API), com o detalhe "Casal · Sua parte". "Gasto até agora" é o gasto
  consolidado (pessoal + sua parte do casal), a mesma base dos KPIs do painel nesse modo — por
  isso aqui a mistura não cria uma terceira base, ao contrário de "Gastos por banco" (§22).
- **Estados**:
  - _Carregando_: skeleton com 2 números e 3 linhas (tempo mínimo de §21).
  - _Erro_: `BlockError` ("Não foi possível carregar" + "Tentar de novo").
  - _Sem nenhum recorrente ativo_: `CompactEmpty` "Nenhum gasto recorrente." + botão secundário
    "Criar recorrente" (abre o "Novo recorrente" no escopo do painel).
  - _Mês corrente, tudo já lançado_: `CompactEmpty` "Os recorrentes de novembro já foram todos
    lançados." + "ver recorrentes".
  - _Mês passado_: `CompactEmpty` "Mês encerrado: os recorrentes já foram lançados." (sem
    totais — nada mais vai cair).
  - _Mês futuro_: todos os ativos com cobrança naquele mês (os que começam depois ficam fora);
    "Já lançado R$ A" é o mesmo número da manchete do mês futuro (§18).
- **360px** (revisto na aprovação): o contêiner fica com ~328px, e em duas colunas "R$ 9.302,47"
  já encostava na borda (um valor de 5 dígitos estouraria) e "Sua metade: R$ x" quebrava. Por
  isso, abaixo de 384px de contêiner os totais ficam **um embaixo do outro**. "Sua metade: R$ x"
  só pode quebrar entre o rótulo e o valor (o `MoneyText` nunca quebra). A meta da linha vai
  para baixo da descrição; valor fixo à direita. Alvos ≥ 24px (rodapé e botão).
- **Valores da lista** sem sinal e na cor do texto (é previsto, não lançamento), mesmo ao lado
  de "Próximas parcelas", que usa "−R$" em vermelho porque mostra lançamentos que já existem.
- **Acessibilidade**: `section` com **`h2`**, como os outros blocos do painel (o `h1` é o da
  página; nenhum bloco fica dentro de outro); totais em `dl` (`dt` rótulo, `dd` valor); lista `ul`
  com `aria-label` "Recorrentes que ainda vão cair em novembro"; cada item lido como "30 de
  novembro, Curso de inglês, R$ 389,00, Itaú, Pix". A cor de membro sempre com o nome escrito.
- **Movimento**: o do painel (esmaecer da troca de mês, 220ms); números não contam.

#### 23.3.1 A conta completa (29/11/2026 — `opcoes-previsto-detalhes.pdf`, escolhidas C1 + P1 + B1)

- **"Ainda vai cair" com os lançados de data futura** (ADR 0027, revisão de 29/11): no mês em
  andamento, "Ainda vai cair" = recorrentes não gerados + despesas já lançadas com data depois de
  hoje (`scheduledCents`). Quando há alguma (`scheduledCents > 0`), o rótulo do total vira
  **"Ainda vai cair · recorrentes e parcelas"** (só com as duas origens; sem recorrente a cair,
  fica "Ainda vai cair"). O vazio compacto "Os recorrentes de novembro já
  foram todos lançados." só aparece com `forecastCents = 0`; se os recorrentes já saíram mas há
  lançados com data depois de hoje, o bloco mostra os totais (clicáveis), o subtítulo "O que
  ainda vai cair em novembro" e, no lugar da lista, uma linha-botão "Lançados com data depois de
  hoje · R$ X ›" (`scheduledCents` da API; o bloco não tem a contagem) que abre o painel.
- **C1 — o valor vira botão**: cada total ganha uma seta `›` depois do valor (`size-5`,
  `text-subtle`). O botão fica no `dd` (o `dl` continua) e, por um `::after`, a área de toque é
  o **total inteiro** (rótulo + valor + linhas de apoio, ≥ 44px). Só com mouse
  (`hover` + `pointer: fine`): fundo `interaction-hover` no total e valor sublinhado; teclado:
  anel de foco (2px `focus`) no total inteiro; toque: afunda (`press`, 0,97), sem hover preso.
  Nome lido: "Fim do mês com os recorrentes, R$ 6.972,80. Ver a conta completa"
  (`aria-haspopup="dialog"`). A linha **"e mais N · R$ Z"** também vira botão (texto em `text`,
  peso 500, seta; ≥ 44px no celular).
- **P1 — onde abre**: o `SidePanel` da "Compra parcelada" (560px à direita; folha que sobe no
  celular, X de 40px), aberto pela URL (`?previsto=true`). Mês passado não abre. Esc fecha e o
  foco volta ao valor clicado. Sobretítulo "Previsto do mês · Pessoal | Casal | Com a sua parte
  do casal"; título "Dezembro de 2026"; meta com o estado do mês ("Em andamento · hoje é 10 de
  dezembro" / "Mês que vem · ainda não começou" / "Ainda não começou").
- **A conta em três linhas** (tabela, valores à direita, `tabular-nums`): "Gasto até agora"
  (mês futuro: "Já lançado") com "N lançamentos" · "+ Ainda vai cair" com "N recorrentes" (ou
  "N parcelas e N recorrentes") · "= Fim do mês com os recorrentes" sobre a régua de 2px, em
  `kpi-sm`. Casal: duas colunas **Casal | Sua metade** (da API). Consolidado: nota "Itens do
  casal entram pela sua parte (metade)."
- **B1 — duas seções**, cada uma com sobretítulo + "N itens · R$ X" e uma frase de origem:
  1. **"Gasto até agora"** — "Despesas lançadas de 1º de dezembro até hoje." (futuro: **"Já
     lançado"** — "Parcelas e lançamentos com data em dezembro."). Todos os lançamentos
     (`spent`); gerado por recorrente leva o ícone de repetição.
  2. **"Ainda vai cair"** com o selo tracejado **"Previsto"** (texto; o tracejado é reforço) —
     "O app lança cada um sozinho, no dia." (corrente: "Recorrentes que o app ainda vai lançar
     este mês, no dia de cada um."). Com lançados de data futura, a seção se divide em
     **"Lançados com data depois de hoje"** (`scheduled`, "1 parcela · R$ X") e **"Recorrentes"**
     (`recurring`, com o selo), cada uma com o subtotal.
- **Linhas** (botão, ≥ 52px): data · descrição (até 2 linhas) com a meta (pessoal: ponto +
  categoria · banco · pagamento; casal: ponto da pessoa + "você pagou"/"Laura pagou" — no que vai
  cair, "Você paga"/"Laura paga" — · categoria; consolidado: categoria · "Casal · Sua parte") ·
  valor **sem sinal, cor do texto** (casal: "sua metade R$ x" embaixo; consolidado: a sua parte)
  · seta. No celular a categoria sai da meta. Tocar num **lançamento** abre o editor por cima
  (`?lancamento=` + `?previsto`) com **"← Previsto do mês"**, que volta ao painel; tocar num
  **recorrente** abre "Editar recorrente" por cima (`?editarRecorrente=`), com a mesma volta.
  Fechar o editor fecha tudo. Cada linha é lida inteira ("15 de dezembro, Plano de saúde,
  R$ 462,91, previsto, Saúde, Bradesco, Boleto").
- **Rodapé fixo** (fora da rolagem): **"Ver em Lançamentos"** (o mês, mesmo escopo, só
  despesas, `proximos=aberto` — a seção "Próximos lançamentos/Próximas parcelas" já vem aberta;
  consolidado: `contexto=todos`) e **"Ver recorrentes"**. Botões secundários; 44px no celular,
  lado a lado.
- **Estados**: a conta aparece na hora (vem do bloco); as listas (`GET
/api/dashboard/recurring-forecast/details`, buscado só ao abrir) carregam em 3 linhas de
  esqueleto; erro só nelas ("Não foi possível carregar os lançamentos." + "Tentar de novo");
  vazio: "Nada lançado em janeiro ainda." / "Nenhuma despesa lançada em dezembro até hoje." /
  "Nada mais vai cair em dezembro."; lista cortada pela API (> 500): "mostrando os 500 mais
  recentes · Ver em Lançamentos" (contagens e somas continuam exatas). Plural certo ("1
  lançamento").
- **Movimento**: só o do `SidePanel` (desliza da direita / folha sobe; com menos movimento, só
  esmaece). Números não contam, linhas não entram em cascata.

_Origem: skill `dataviz-financeiro` (total previsto separado do realizado, rótulos
explícitos, estados vazio/erro), Atlassian (cartões de resumo com o cálculo visível), GOV.UK
(dizer de onde vem o número), Carbon (estados vazios compactos)._

## 24. Status financeiro (29/11/2026 — `opcoes-status-financeiro.pdf` e `opcoes-status-proximo-mes.pdf`)

Página própria, **só pessoal**, no menu entre Lançamentos e Orçamentos (L1). Regras do produto no
[ADR 0028](../adr/0028-status-financeiro.md) e na revisão "próximo mês"; tudo pronto da API
(`GET /api/dashboard/balance-status`), o front não soma dinheiro. Capturas aprovadas refeitas por
`status-financeiro-capturas` em `apps/web/e2e/.capturas/` (fora do git).

- **Layout A**: dois cartões lado a lado a partir de 1024px (empilhados antes, o corrente
  primeiro), com as linhas da conta alinhadas entre si (`subgrid`). O corrente tem a régua cheia
  e o selo "Em andamento"; o próximo, régua **tracejada** e selo tracejado "Próximo mês" — o
  tracejado é o código de "previsto" do app inteiro (§18), sempre com texto junto.
- **N2 — dois números por mês**: "Resultado de <mês>" (receitas − gastos lançados − recorrentes
  a cair; verde com "+" e "sobra no mês", vermelho com "−" e "falta no mês" — nunca só cor) e "Fim
  de <mês>" (+ o que veio do mês anterior; neutro, em tinta). Quando os sinais diferem, uma frase
  explica ("Em dezembro falta R$ X, mas ainda termina positivo graças aos R$ Y que vêm de
  novembro").
- **Conta aberta (R1)**: Receitas lançadas · (Receitas recorrentes a entrar) · Gastos lançados ·
  Recorrentes que ainda vão cair · = Resultado (faixa `surface-sunken`) · ↳ Veio de <mês> · = Fim
  (régua). Cada linha com contagem, os 3 primeiros itens e "Ver N …" para abrir a lista. A linha
  das receitas recorrentes (revisão 2026-12-01) aparece **nos dois cartões ou em nenhum** — só
  quando algum dos meses tem receita recorrente —, para as linhas do `subgrid` seguirem
  alinhadas; "Receitas lançadas" (antes "Receitas do mês") deixa claro que ela não é o total.
- **Só no mês corrente**: "Hoje, 29 de novembro: R$ X", a frase do ponto mais baixo (fio verde
  "positivo o mês todo" ou vermelho "chega a −R$ X no dia N · volta ao positivo no dia M") e o
  gráfico "Saldo dia a dia" (linha cheia = aconteceu, tracejada = ainda vai acontecer, ponto no
  mais baixo, linha do zero; "ver tabela").
- **Mês a mês**: tabela com Veio do anterior, Receitas, Gastos, Resultado do mês e Fim do mês;
  coluna Mês fixa; estado escrito (Fechado, Em andamento, Próximo); o próximo em itálico com fio
  tracejado. Aviso discreto "Nenhuma receita lançada em <mês> ainda" (ícone de informação, não
  alerta).
- **"Como a conta é feita"**: letra pequena com os limites (só o que está lançado e é pessoal;
  compra no cartão conta na data da compra; meses depois do próximo não entram) e o ponto de
  partida, com o link "Ajustar ponto de partida".
- **Ponto de partida (S2, Preferências)**: Data + "Nesse dia você" `ChoiceGroup` **Tinha dinheiro
  | Estava devendo** + Valor "sempre positivo" (o sinal nunca é digitado) e a frase de
  conferência ("Em 31 de agosto de 2026 você tinha R$ 2.300,00…"). Remover pede confirmação
  ("Remover o ponto de partida?", foco em Cancelar, ação `negative`) e o aviso oferece "Desfazer".
- Nenhum token novo.

_Origem: GOV.UK (frase de conferência antes de salvar; rótulos de estado escritos), Carbon
(tabela de dados com coluna fixa), Atlassian (ação destrutiva com saída segura e desfazer), skill
`dataviz-financeiro` (linha para evolução, tracejado = previsto, resumo textual e "ver tabela"),
Spectrum (copy direta: "sobra no mês" / "falta no mês")._

## 25. Auditoria de acabamento com as skills do Emil (29/11/2026, PR #24 do repositório original)

Revisão do app inteiro com `.claude/skills/emil-design-eng` e afins. Antes e depois em capturas
de revisão fora do git.

- **Folhas** (menu do celular, filtros, compra parcelada): sem alça; botão **X de 40px** no canto,
  fora da rolagem. O menu fecha ao tocar num item.
- **Filtros de Lançamentos abaixo de 1024px**: busca à vista + botão **"Filtros (n)"** (n = filtros
  com valor) que abre uma folha com Período, Categoria, Pagamento, Banco, Contexto, "Limpar" e
  "Ver lançamentos". Cada mudança já vale.
- **Casal**: rótulos compactos usam o primeiro nome; descrições em até 2 linhas no celular (em
  vez de cortar numa só). Recorrentes com datas curtas ("Próximo: 12 dez").
- **App instalado**: `viewport-fit=cover` + áreas seguras (`env(safe-area-inset-*)`) no
  cabeçalho e na barra inferior; `theme-color` segue o tema claro/escuro.
- Retorno ao toque nas linhas, um só aviso de carregamento por tela, números grandes que cabem
  valores de milhão em 360px, spinner mais lento com "menos movimento".

_Origem: Apple HIG (áreas seguras, cor da barra de status), Material 3 (bottom sheet com fechar
explícito), Emil Kowalski (retorno imediato ao toque, menos movimento sem perder o estado),
GOV.UK (filtros com contagem e "Limpar")._
