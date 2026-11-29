# Tokens — catálogo e regras de uso

Fonte da verdade: `packages/tokens/src/tokens/*.ts` (tipado). O build gera
`packages/tokens/dist/tokens.css` (CSS puro) e `packages/tokens/dist/tailwind-theme.css`
(Tailwind v4). Decisões e referências de origem: [`design-system-v0.md`](./design-system-v0.md).
Direção aprovada: **Tinta & Papel v2** (`opcao-1-tinta-e-papel-v2.pdf`, PDF de opções fora do repositório).

## Como consumir

```css
/* apps/web/src/styles/globals.css */
@import 'tailwindcss';
@import '@repo/tokens/tailwind-theme.css';
/* opsz.css = eixos wght + opsz (Inter Display nos KPIs, Fraunces 144 nas manchetes) */
@import '@fontsource-variable/inter/opsz.css';
@import '@fontsource-variable/fraunces/opsz.css';
@import '@fontsource-variable/fraunces/opsz-italic.css'; /* marca "Finanças" e notas */
```

```ts
import {
  deriveAccent,
  accentStyleSheet,
  accentPresets,
  cssVar,
  memberColorVar,
} from '@repo/tokens';
```

- Sem Tailwind (ex.: página de docs): `@import '@repo/tokens/tokens.css';`.
- Tema: `data-theme="light" | "dark"` no `<html>`; sem o atributo, segue `prefers-color-scheme`.
- Destaque escolhido: injete `accentStyleSheet(presetId)` num `<style id="accent">` após o CSS
  base (cobre claro, escuro e automático). O padrão (`azul-tinta`) já está no CSS.

### Build e versionamento

`pnpm --filter @repo/tokens build` (tsx). O `dist/` é **versionado** (exceção no `.gitignore`):
é a opção mais simples e confiável no Vercel — nenhum consumidor depende de um passo de build
antes de `typecheck`/`test`/`vite build`. O teste `css.test.ts` usa o próprio `dist/*.css` como
snapshot: se alguém mudar um token e esquecer o build, `pnpm check` falha.

## Camadas (nomenclatura inspirada em Atlassian)

1. **Primitivos** — `--ref-color-<família>-<L×1000>` (ex.: `--ref-color-ink-245`). Famílias:
   `paper` (neutro quente, matiz 85), `ink` (azul-noite, 262), `blue`, `green`, `red`, `amber`,
   `teal`, `orange`. **Proibido em componentes.**
2. **Semânticos** — `--color-*`, `--space-*`, `--radius-*`, `--elevation-*`, `--motion-*`,
   `--text-*`, `--size-*`, `--layout-*`. É o que componentes usam.
3. **Componente** — só quando necessário; hoje nenhum (alturas vêm de `--size-control-*`).

## Cor — semânticos

| Token                     | Claro                           | Escuro                           |
| ------------------------- | ------------------------------- | -------------------------------- |
| `--color-bg`              | #f8f5ef · oklch(97.2% 0.009 85) | #0b0f18 · oklch(17% 0.02 262)    |
| `--color-surface`         | #fdfbf7 · oklch(98.8% 0.006 85) | #121721 · oklch(20.5% 0.022 262) |
| `--color-surface-raised`  | #fffdfa · oklch(99.5% 0.004 85) | #1a212c · oklch(24.5% 0.024 262) |
| `--color-surface-overlay` | #fffdfa · oklch(99.5% 0.004 85) | #242c39 · oklch(29% 0.026 262)   |
| `--color-surface-sunken`  | #f0ece4 · oklch(94.5% 0.012 85) | #060a12 · oklch(14.5% 0.018 262) |
| `--color-text`            | #191f2b · oklch(24% 0.025 262)  | #efebe2 · oklch(94% 0.012 85)    |
| `--color-text-subtle`     | #555b66 · oklch(47% 0.02 262)   | #afaaa0 · oklch(74% 0.015 85)    |
| `--color-border`          | #d4d0c8 · oklch(86% 0.012 85)   | #373d48 · oklch(36% 0.02 262)    |
| `--color-border-input`    | #7e7a70 · oklch(58% 0.015 85)   | #747b87 · oklch(58% 0.02 262)    |
| `--color-rule`            | #191f2b · oklch(24% 0.025 262)  | #afaaa0 · oklch(74% 0.015 85)    |
| `--color-accent`          | #1e5099 · oklch(44% 0.13 258)   | #85b4f0 · oklch(76% 0.1 255)     |
| `--color-accent-contrast` | #fdfcf8 · oklch(99% 0.005 85)   | #0d121b · oklch(18% 0.02 262)    |
| `--color-positive`        | #106c3e · oklch(47% 0.11 155)   | #65c98c · oklch(76% 0.13 155)    |
| `--color-negative`        | #b02b27 · oklch(50% 0.17 27)    | #f3827a · oklch(73% 0.14 25)     |
| `--color-warning`         | #b17000 · oklch(60% 0.13 70)    | #e9b452 · oklch(80% 0.13 80)     |
| `--color-focus`           | #1e5099 · oklch(44% 0.13 258)   | #9cc7ff · oklch(82% 0.091 255)   |
| `--color-member-a`        | #036e8b · oklch(50% 0.094 225)  | #5cb8da · oklch(74% 0.1 225)     |
| `--color-member-b`        | #bf5914 · oklch(58% 0.15 48)    | #f0995b · oklch(76% 0.13 55)     |
| `--color-on-member`       | #ffffff · oklch(100% 0 85)      | #0d121b · oklch(18% 0.02 262)    |
| `--color-on-negative`     | #ffffff · oklch(100% 0 85)      | #0d121b · oklch(18% 0.02 262)    |
| `--color-bank-bradesco`   | #d7253a · oklch(57% 0.21 22)    | #dd3241 · oklch(59% 0.205 22)    |
| `--color-bank-itau`       | #d37438 · oklch(65.5% 0.14 50)  | #e76e08 · oklch(67% 0.175 50)    |
| `--color-bank-nubank`     | #820ccf · oklch(49% 0.25 304)   | #a23ff6 · oklch(59.5% 0.255 304) |
| `--color-bank-other`      | #555b66 · oklch(47% 0.02 262)   | #afaaa0 · oklch(74% 0.015 85)    |

Derivados por `color-mix` (acompanham tema e destaque, à la cores alpha da Atlassian):
`--color-accent-hover`, `--color-negative-hover`, `--color-accent-subtle` (fundo de seleção, `<mark>` da busca),
`--color-interaction-hover`, `--color-interaction-pressed`, `--color-scrim` (atrás de folha/diálogo).

### Regras de uso de cor

- **Elevação** (redesenho premium, Fase 2) — **blocos sem fundo nos dois temas**: ficam no
  `bg`, organizados pela régua de 2px (`rule`) e por fios de 1px (`border`) — faixa de KPIs,
  blocos do painel, topo e medidor do mês. No claro, `surface-sunken` agrupa (trilhas de barra,
  seleção). No escuro, o tom fica para o que flutua ou se toca: `surface` (1: masthead),
  `surface-raised` (2: botões, campos, busca, célula "sem gasto" do calendário) e
  `surface-overlay` (3: menu, busca aberta, tooltip, folha, painel, diálogo). No escuro, nada
  mais escuro que o `bg` (evitar `surface-sunken`). Trilhas de barra nos blocos usam
  `interaction-pressed` (texto a 12–14%), que funciona nos dois temas.
- **Bordas**: `border` (≈ 1,4:1) é só para fios e divisórias decorativas. **Contorno de campo e
  controle** (input, select, radio, checkbox, segmentado) usa `border-input` (≥ 3:1 contra
  `bg`/`surface`/`raised`/`overlay`, WCAG 1.4.11).
- **Texto**: `text` para conteúdo, `text-subtle` para rótulos/apoio. Nunca cinza próprio.
- **Destaque** (`accent`): botão primário, seleção, aba ativa, link. Não colorir números
  com ele (exceto o valor do acerto no casal). Não usar em áreas grandes.
- **Receita/despesa**: `positive`/`negative` **sempre com sinal** (`+`/`−`) ou ícone de seta.
  `warning` só em orçamento 80–100% e avisos.
- **Foco**: `focus` fixo (não muda com o destaque), anel de 2px com offset 2px.
- **Membros**: `member-a` = 1º membro a entrar no casal, `member-b` = 2º — iguais para os dois
  usuários, não mudam com o destaque; sempre com rótulo ("Você", nome). Texto sobre a cor do
  membro (iniciais do avatar) usa `on-member`.
- **Bancos** (`bank-*`, §22 do design system): só a barra e o marcador do bloco "Gastos por
  banco" (pessoal). Nunca em texto, valor, fundo de área grande, selo ou lista de lançamentos;
  o nome do banco está sempre escrito ao lado. "Outros" = `bank-other` (barra cheia neutra);
  "Sem banco" = barra vazada tracejada em `text-subtle` (sem token próprio).
- **Sobre `negative`** (botão danger, selo de erro): texto/ícone em `on-negative` (≥ 4.5:1 testado).
- **Categoria sem cor própria**: `--color-chart-other` (= tom do texto sutil, ≥ 3:1), sempre
  **vazada** (contorno 1,5px, sem preenchimento; bolinha vazada nas listas). Usada na categoria
  "Sem cor" (Outros, Outras receitas) ou quando duas categorias do mesmo gráfico teriam a mesma cor.
- **Gráficos**: `--color-chart-1..16` (alias `--chart-1..16`); cor fixa por categoria
  (`system_key`/id estável), nunca por posição. ≥ 3:1 contra `bg`, `surface`, `surface-raised` e
  `surface-overlay` nos dois temas. Cor livre ("Personalizada"): ver seção própria abaixo.

## Cor de destaque personalizável

`deriveAccent(presetId | hue | { hue, chroma }, theme)` — função pura: parte do preset e ajusta
**só a luminosidade** até garantir texto-sobre-destaque ≥ 4.5:1 e destaque contra
`bg`/`surface`/`raised`/`overlay` ≥ 4.5:1 (pode ser usado como cor de link). Testado para os 6
presets e para qualquer matiz (passo de 15°) nos dois temas.

| Preset     | id           | Claro                          | Escuro                         |
| ---------- | ------------ | ------------------------------ | ------------------------------ |
| Azul-tinta | `azul-tinta` | #1e5099 · oklch(44% 0.13 258)  | #85b4f0 · oklch(76% 0.1 255)   |
| Petróleo   | `petroleo`   | #01464c · oklch(36% 0.061 205) | #90e1ea · oklch(86% 0.08 205)  |
| Musgo      | `musgo`      | #325f27 · oklch(44% 0.1 140)   | #96be8e · oklch(76% 0.08 140)  |
| Ameixa     | `ameixa`     | #6b3a7f · oklch(44% 0.12 315)  | #c89fdb · oklch(76% 0.096 315) |
| Vinho      | `vinho`      | #862c56 · oklch(44% 0.13 355)  | #e695b4 · oklch(76% 0.104 355) |
| Grafite    | `grafite`    | #4d535e · oklch(44% 0.02 262)  | #acb1bc · oklch(76% 0.016 262) |

**Petróleo profundo** (Fase 5, escolha 3-2, 25/11/2026): o nome exibido continua "Petróleo", mas
o tom saiu de L 44% / 76% para **36% no claro e 86% no escuro**. O motivo: o Petróleo antigo
(#005e66 / #70c0c9) ficava a ΔE OKLab 0,07 / 0,04 do `member-a` (#036e8b / #5cb8da), e no casal
botões e links pareciam "a cor do 1º membro". Agora a distância é 0,146 no claro e 0,126 no escuro
(deuteranopia 0,142 / 0,129 · protanopia 0,153 / 0,122), testada (≥ 0,12 contra `member-a` e
`member-b`, normal e com daltonismo simulado). A separação vem da luminosidade, que se mantém
para daltônicos. Contraste também melhora: texto sobre o destaque 10,3:1 (claro) / 12,6:1
(escuro); destaque sobre a superfície menos favorável 9,8:1 / 9,5:1. O anel de foco não muda
(`--color-focus` com offset de 2px, desenhado sobre a superfície). No claro o croma fica em 0,061
(pedido 0,075) porque o sRGB não comporta mais nessa luminosidade; o valor exibido é o real.
Junto com essa troca, o valor do saldo do casal passa a usar a cor do texto em negrito, não a
cor de destaque.

Ainda ficam perto do `member-a` (ΔE < 0,10): **Azul-tinta no escuro** (0,055) e, com daltonismo
simulado, Ameixa e Grafite no escuro. Por isso nenhuma tela do casal usa o destaque para
identificar pessoa (sempre `member-a/b` + rótulo), e o saldo vai na cor do texto.

## Paleta categórica

16 cores (Fase 5, opção C, design-system-v0 §17). Nomes em `categoryColorNames` (rótulo visível
e do leitor de tela).

| Token              | Nome      | Claro   | Escuro  |
| ------------------ | --------- | ------- | ------- |
| `--color-chart-1`  | Azul      | #376296 | #5ca5ed |
| `--color-chart-2`  | Ocre      | #8d5c00 | #f78507 |
| `--color-chart-3`  | Verde     | #008763 | #00d998 |
| `--color-chart-4`  | Vinho     | #902c49 | #ec4685 |
| `--color-chart-5`  | Mostarda  | #a98902 | #ffde11 |
| `--color-chart-6`  | Roxo      | #56257b | #9d53d0 |
| `--color-chart-7`  | Cinza     | #799199 | #c5e4f2 |
| `--color-chart-8`  | Marrom    | #4b2e14 | #996e23 |
| `--color-chart-9`  | Framboesa | #ab2776 | #f68ac2 |
| `--color-chart-10` | Bronze    | #624900 | #d3b36c |
| `--color-chart-11` | Oliva     | #777e33 | #9ba260 |
| `--color-chart-12` | Esmeralda | #02a356 | #03f484 |
| `--color-chart-13` | Turquesa  | #058296 | #4dc0d8 |
| `--color-chart-14` | Anil      | #5a78e2 | #9db6ff |
| `--color-chart-15` | Lavanda   | #926abe | #dfc5ff |
| `--color-chart-16` | Amora     | #720655 | #cc73aa |

ΔE OKLab mínimo entre pares (visão típica · deuteranopia · protanopia):

- **8 principais (1–8)**: claro 0,133 · 0,092 · 0,086; escuro 0,182 · 0,114 · 0,125. Testes
  exigem ≥ 0,12 típica e ≥ 0,08 com daltonismo.
- **16 cores**: claro 0,088 · 0,055 · 0,058; escuro 0,089 · 0,052 · 0,055. Testes exigem ≥ 0,08
  típica e ≥ 0,05 com daltonismo. Por isso o nome da categoria acompanha sempre a cor.

## Escala sequencial (`--color-seq-1..4`, Fase 7)

Intensidade do calendário "Dias do mês" (e "Dias do casal"). São 4 faixas derivadas da **cor de
destaque**, que mudam junto com a escolha da pessoa. A mistura é feita em **OKLab** (em OKLCH a
matiz giraria do azul ao papel passando pelo verde). Aprovado no parecer da Fase 7.

| Token           | Claro                    | Escuro                   | Número em cima                          |
| --------------- | ------------------------ | ------------------------ | --------------------------------------- |
| `--color-seq-1` | 20% destaque + `surface` | 20% destaque + `surface` | `--color-text`                          |
| `--color-seq-2` | 42% destaque + `surface` | 32% destaque + `surface` | `--color-text`                          |
| `--color-seq-3` | 85% destaque + `surface` | 46% destaque + `surface` | claro `accent-contrast` · escuro `text` |
| `--color-seq-4` | 75% destaque + `text`    | 75% destaque + `text`    | `--color-accent-contrast`               |

No escuro (redesenho premium, Fase 2) o nível médio (3) fica num azul fundo com **texto normal**,
não o de contraste (o claro não muda). Cada faixa diz o texto em `sequentialMix[tema][i].text`.
A legenda virou a escala "menos ▢▢▢▢▢ mais"; as faixas em reais vão para o leitor de tela e para
o `title` de cada amostra.

- "Sem gasto" usa `--color-surface-sunken` (no escuro, `surface-raised`). Dia que ainda não chegou (ou mês futuro sem nada
  lançado) fica **tracejado** com `--color-border-input`, sem preenchimento.
- Testado em `tokens.test.ts` para os 6 destaques prontos e uma volta inteira de matizes
  (36 passos), nos dois temas: o número tem contraste ≥ 4,5:1 em cada faixa, e as faixas
  vizinhas (incluindo "sem gasto" × 1ª) ficam a ΔE OKLab ≥ 0,05.
- A cor **nunca anda sozinha**. Com o bloco a partir de 21rem, cada dia mostra o valor
  ("R$ 749"; de R$ 1 mil para cima, "2,4 mil", porque o "R$" não cabe na célula). A legenda
  é escrita em reais, e o nome acessível de cada dia traz a data e o valor completo. No
  celular a célula mostra só o dia: o valor fica na lista que abre ao tocar e em "ver tabela".
- Uso só como fundo de célula e na amostra da legenda (`bg-seq-1..4`). Para categoria, use a
  paleta categórica; para membro do casal, `member-a/b`.

## Cor livre de categoria ("Personalizada")

API em `packages/tokens/src/category-colors.ts` (assinaturas estáveis, usadas pelo backend e
pelo frontend):

- `deriveCategoryColor(hex | oklch, theme)`: mantém a matiz e ajusta só a luminosidade até ≥ 3:1
  em todas as superfícies; devolve `{ theme, color, hex, css, adjusted }`.
- `customCategoryColorCss(hex)`: `light-dark(<claro>, <escuro>)` para uma variável inline
  (`--category-color`).
- `resolveCategoryColor(ref, theme)`: OKLCH de `{ index: 1..16 }` ou `{ custom: '#rrggbb' }`.
- `categoryColorWarnings(hex, others)`: avisos `adjusted` / `grayish` / `similar` (não impedem
  salvar); `categoryColorWarningText(warning)` dá o texto pt-BR.
- `categoryColorNames` (nomes das 16), `CUSTOM_CATEGORY_COLOR_LABEL` (`'Personalizada'`),
  `CATEGORY_PALETTE_SIZE` (16) e `hexToOklch` (em `color.ts`).

Limiares: contraste ≥ 3:1 (WCAG 1.4.11); "muito parecida" se ΔE < 0,06 (típica) ou < 0,04 (com
daltonismo); "quase cinza" se croma < 0,035.

## Tipografia

Famílias: `--font-display` (Fraunces Variable — manchetes e títulos de bloco),
`--font-sans` (Inter Variable — interface e **todos os números**), `--font-mono` (só código).

| Token (`--text-*`) | Mobile | Desktop (≥ 1024px) | Peso | Família | Uso                         |
| ------------------ | ------ | ------------------ | ---- | ------- | --------------------------- |
| `hero`             | fluido | fluido             | 620  | sans    | saldo no topo do painel     |
| `display`          | 32/36  | 46/48              | 400  | display | "Boa tarde, Sandro"         |
| `title`            | 28/34  | 34/40              | 400  | display | "Espaço do casal"           |
| `section`          | 18/24  | 21/26              | 600  | display | título de bloco             |
| `lead`             | 16/24  | 18/26              | 400  | sans    | frase-resposta              |
| `kpi`              | 32/36  | 42/48              | 600  | sans    | valor de KPI (tabular)      |
| `kpi-sm`           | 26/32  | 30/36              | 600  | sans    | KPI secundário              |
| `stat`             | 22/28  | 30/34              | 600  | sans    | faixa de KPIs (Fase 2)      |
| `masthead`         | fluido | fluido             | 600  | display | marca nas telas de entrada  |
| `body`             | 16/24  | 14/20              | 400  | sans    | texto corrido, tabelas      |
| `body-sm`          | 14/20  | 13/18              | 400  | sans    | descrições, listas densas   |
| `label`            | 13/18  | 12/16              | 500  | sans    | rótulos de campo, legendas  |
| `overline`         | 11/16  | 11/16              | 600  | sans    | "SALDO DO MÊS" (caixa alta) |
| `axis`             | 11/14  | 11/14              | 400  | sans    | eixos de gráfico            |

Cada um traz `--line-height`, `--font-weight` e `--letter-spacing` (Tailwind: `text-kpi`).

`hero` (redesenho premium, Fase 2) é **fluido**: `clamp(3rem, 19cqi, 4.5rem)` no celular e
`clamp(4rem, 8.6cqi, 8.25rem)` no computador, relativo à largura do contêiner do topo
(`@container`); altura de linha 0,86 e `letter-spacing` −0,05em. "R$" (0,3em) e centavos
(0,4em) vão menores em `text-subtle` (`<MoneyFigure variant="hero">`); na faixa de KPIs
(`text-stat`) só os centavos descem para 0,55em. O leitor de tela ouve o valor inteiro.
`masthead` (Fase 3) é a marca "Finanças" enorme, em Fraunces itálica, nas telas de entrada
(Entrar, Criar conta, Autorizar, Convite): `clamp(4rem, 26cqi, 6.5rem)` no celular e
`clamp(5.25rem, 13cqi, 12.25rem)` no computador, relativo ao contêiner da página; altura de linha
0,86 e `letter-spacing` −0,045em. Só para a marca — nunca para números ou títulos de página.

Regras: números sempre com `tabular-nums` (Inter); Fraunces nunca em números, tabelas ou eixos;
manchetes com `font-variation-settings: 'opsz' 144`, títulos de bloco `'opsz' 36`.

## Espaço, raio, tamanhos, layout

- `--space-*` (base 8, à la Atlassian): `025`=2 · `050`=4 · `100`=8 · `150`=12 · `200`=16 ·
  `300`=24 · `400`=32 · `500`=40 · `600`=48 · `800`=64 · `1000`=80 px. No Tailwind, a escala
  padrão (`p-2` = 8px) é compatível; use múltiplos de 2 (8px).
- `--radius-*`: `none` 0 (blocos) · `sm` 2 · `control` 4 (botões, campos, kbd) · `overlay` 6
  (menu, busca, tooltip) · `sheet` 12 (folha mobile) · `full` (avatar, botão da conta). Aliases
  shadcn no Tailwind: `rounded-xs`=2, `rounded-md`=4, `rounded-lg`=6, `rounded-xl`=12.
- `--size-icon-sm|md|lg`: 16 · **18** (padrão em menus e botões) · 20 (mobile).
- `--size-overlay-search` 420 · `--size-overlay-menu` 360 (no mobile, limitar a `100vw − 32px`) ·
  `--size-overlay-panel` 560 (painel lateral da Fase 6; no mobile vira folha inferior).
  Tailwind: `w-(--size-overlay-menu)`, `size-(--size-icon-md)`.
- `--size-*`: `target-min` 24 · `control-sm` 32 · `control-md` 36 (desktop) · `control-lg` 40
  (toque, ícones do mobile) · `focus-ring-width` 2 · `focus-ring-offset` 2 · `rule-width` 2 · `alert-bar` 3 (fio do
  aviso de erro, Fase 3) ·
  `hairline-width` 1.
- `--layout-*`: `max-width` 1440 · `gutter` (16 mobile / 48 desktop) · `masthead-height` 64.
- Breakpoints extras no Tailwind: `tablet` 640 · `desktop` 1024 · `wide` 1440 (padrões mantidos).

## Elevação

| Token                        | Claro                             | Escuro |
| ---------------------------- | --------------------------------- | ------ |
| `--elevation-shadow-raised`  | none                              | none   |
| `--elevation-shadow-overlay` | 0 10px 28px … / 0 2px 6px (sutil) | none   |

Tailwind: `shadow-overlay`, `shadow-raised` — **todas as outras sombras foram removidas**
(`--shadow-*: initial`). Overlay no escuro = `surface-overlay` + `border`.

## Motion

Decisão e critério em [ADR 0026](../adr/0026-movimento.md). Use sempre os tokens, nunca ms ou
curvas literais.

| Duração (`--motion-duration-*`) | ms        | Uso                                               |
| ------------------------------- | --------- | ------------------------------------------------- |
| `press`                         | 160       | `:active` (utilitários `press`/`press-strong`)    |
| `hover`                         | 150       | cor, fundo, borda, opacidade (`transition-fast`)  |
| `popover` / `popover-exit`      | 180 / 130 | menu, select, popover, tooltip                    |
| `move`                          | 200       | movimento na tela: thumb do switch, reordenar     |
| `indicator`                     | 240       | indicador deslizante (aba, Pessoal/Casal, pílula) |
| `swap` / `swap-exit`            | 220 / 120 | troca de mês (entra / sai) e crossfade            |
| `entrance`                      | 480       | entrada do painel (1º carregamento da sessão)     |
| `entrance-figure`               | 640       | entrada do número principal (desfoque 6px → 0)    |
| `entrance-fill`                 | 700       | barra do medidor do mês crescendo (`scaleX`)      |
| `reveal`                        | 900       | marca das telas de entrada (`clip-path`)          |
| `dialog` / `dialog-exit`        | 260 / 130 | diálogo central e véu                             |
| `sheet` / `sheet-exit`          | 420 / 260 | folha mobile e painel lateral                     |
| `toast` / `toast-exit`          | 400 / 200 | toast                                             |
| `pulse`                         | 1200      | ciclo do pulso do Skeleton                        |
| `highlight`                     | 1400      | linha nova acendendo (só cor)                     |

| Curva (`--motion-easing-*`, Tailwind `ease-*`) | Valor                             | Uso                       |
| ---------------------------------------------- | --------------------------------- | ------------------------- |
| `out`                                          | `cubic-bezier(0.23, 1, 0.32, 1)`  | entrar, sair, resposta    |
| `in-out`                                       | `cubic-bezier(0.77, 0, 0.175, 1)` | movimento na tela         |
| `drawer`                                       | `cubic-bezier(0.32, 0.72, 0, 1)`  | folha e painel            |
| `gentle`                                       | `ease`                            | cor/fundo no hover, toast |

Não há ease-in (as curvas padrão do Tailwind saem: `--ease-*: initial`). Escalas
`--motion-scale-*`: `press` 0.97 · `press-strong` 0.95 · `popover` 0.97 · `dialog` 0.96.

Em `prefers-reduced-motion: reduce` nada zera: as durações acima de 200ms caem para 200ms
(`motion.reduced.fadeMax`, `reducedMotionDurations()` — menos `pulse` e `highlight`, que só
mudam cor), e o globals.css troca as animações com deslocamento/escala por fade, desliga o
`press`, para o pulso do Skeleton e deixa a bolinha do Switch trocar de lado sem deslizar.

## Tailwind v4 — o que muda para quem vem do shadcn/ui

- Cores padrão (`red-500` etc.) **não existem**; use `bg-surface`, `text-text-subtle`,
  `border-border`, `bg-accent`, `text-accent-contrast`, `fill-chart-3`…
- Mapeamento sugerido ao adaptar componentes shadcn: `background`→`bg`, `foreground`→`text`,
  `card`→`surface`, `popover`→`surface-overlay`, `primary`→`accent`,
  `primary-foreground`→`accent-contrast`, `muted`→`surface-sunken`,
  `muted-foreground`→`text-subtle`, `input`/`border`→`border`, `ring`→`focus`,
  `destructive`→`negative`. **Atenção:** o `accent` do shadcn é o fundo de hover de itens —
  aqui use `interaction-hover`; o nosso `accent` é a cor de destaque.
- `dark:` existe para `[data-theme=dark]`, mas quase nunca é necessário: os tokens já trocam.

## Checklist de revisão (designer)

Nada hard-coded (cor, sombra, ms, px de espaço fora da escala) · só semânticos · `tabular-nums`
em valores · sinal + cor em receita/despesa · foco visível · alvo ≥ 24px (40px no mobile) ·
contraste AA nos dois temas · motion por token.
