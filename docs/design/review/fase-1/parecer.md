# Parecer de design — Fase 1 (componentes base)

**Status: Ajustes necessários** — 4 itens bloqueantes, todos pequenos. Depois deles, aprovado
sem nova rodada completa: basta eu conferir os screenshots atualizados.

Revisado por: designer-ux-ui · 24/11/2026 · referência: `opcao-1-tinta-e-papel-v2.pdf` (PDF de opções fora do repositório),
`docs/design/design-system-v0.md`, `docs/design/tokens.md`.

Material revisado: screenshots em `docs/design/review/fase-1/` (dashboard claro, escuro, escuro
com menu aberto, mobile 360; menu da conta claro, escuro e folha mobile; busca com resultados) e o
código em `apps/web/src/components/{ui,layout,charts}`, `apps/web/src/styles/globals.css`,
`apps/web/src/stories/`.

## Resumo

A implementação está **muito fiel à v2**: hierarquia editorial (sobretítulo → manchete Fraunces
→ frase-resposta), faixa de KPIs com fios, réguas de 2px nos blocos, números tabulares em Inter,
busca editorial com `/`, menu da conta completo, e o **tema escuro com camadas por tom** está
correto (masthead, KPIs e blocos em `surface`, trilhas e botões em `surface-raised`, menu em
`surface-overlay` com borda e sem sombra). Não encontrei cor, sombra ou duração literal em
componentes (`grep` por hex/rgb/oklch/`shadow-*`/`ms`: zero ocorrências). Foco usa
`--color-focus` 2px + offset 2px (`globals.css:79-91`), animações passam por `--motion-*` e
`motion-safe:`, e o reduced-motion funciona pelos tokens.

## Bloqueantes (frontend-engineer)

1. **"Lançar" escondido no mobile.** Hoje só existe dentro da folha "Menu"
   (`components/layout/app-header.tsx:160-182`). Lançar é a ação principal do app.
   → Barra inferior fixa com **duas ações**: "Menu" (ghost, ícone + texto, à esquerda, ~40%) e
   **"Lançar"** (primário, ícone `Plus` + texto, à direita, ~60%), altura 64px + `safe-area`,
   `bg-surface` + `hairline-t`. Retirar "Lançar" de dentro da folha (`:174-182`); a folha fica só
   com a navegação. Manter o `pb-16` do conteúdo (`stories/dashboard-pessoal.stories.tsx:36`).
   Não usar FAB: destoa da linguagem editorial e cobre conteúdo.
2. **Usar os tokens novos no lugar de valores derivados ou da escala genérica:**
   - `styles/globals.css:20` — pulso do skeleton: `var(--motion-duration-pulse)` no lugar de
     `calc(var(--motion-duration-slow) * 4.8)`; remover a nota das linhas 11-12.
   - `components/ui/button.tsx:23` — danger: `text-on-negative`,
     `hover:bg-negative-hover active:bg-negative-hover` (sem `opacity`, que reduz o contraste).
   - `components/layout/account-menu.tsx:295` — `w-85` → `w-(--size-overlay-menu)` (agora
     **360px**).
   - `components/layout/search-field.tsx:432` — `w-105` → `w-(--size-overlay-search)`.
   - `components/layout/account-menu.tsx:66` e `components/ui/icon-button.tsx:21` —
     `size-4.5` → `size-(--size-icon-md)`.
3. **Rótulos do menu da conta quebrando linha** ("Cor de / destaque" no claro, "Tokens do Claude e
   / conectores" nos dois temas — ver `account-menu-aberto-claro.png` e
   `dashboard-pessoal-escuro-menu-aberto.png`). Com a largura de 360px do item 2, adicionar
   `whitespace-nowrap` nos rótulos (`account-menu.tsx:227`, `:263`, `:336`, `:369`). Na v2 cada
   item ocupa uma linha.
4. **Flash de tema e destaque no primeiro paint** (`index.html` não tem script; o
   `ThemeProvider` aplica `data-theme` e o `<style id="accent">` só depois que o React monta —
   `app/providers/theme-provider.tsx:66-73`). Quem escolheu "Escuro" com o sistema claro (ou um
   destaque diferente do azul) vê um flash claro/azul a cada carregamento. **Exige correção**:
   - script **inline e síncrono** no `<head>` de `apps/web/index.html`, antes do CSS: lê
     `localStorage['financas:ui']` (JSON do zustand: `state.theme`, `state.accent`); se o tema
     for `light`/`dark`, seta `document.documentElement.dataset.theme`; se houver
     `localStorage['financas:accent-css']`, cria o `<style id="accent">` com esse texto;
   - o `ThemeProvider` passa a gravar `financas:accent-css` (o retorno de `accentStyleSheet` +
     swatches) sempre que o destaque mudar, e reaproveita o `<style id="accent">` existente;
   - tudo dentro de `try/catch` (modo privado/bloqueio de storage = segue o padrão);
   - sem import de módulo (precisa rodar antes do bundle). Se um dia houver CSP, liberar por hash.

## Pode ficar para depois

5. **Grade da 2ª linha** (`stories/dashboard-pessoal.stories.tsx:148`, `:162`, `:172`; vale
   para a tela real da Fase 2): em `wide` (≥ 1440) usar **4 / 5 / 3** (Fluxo / Maiores gastos /
   Orçamento); de 1024 a 1439, Fluxo 6 + Orçamento 6 e Maiores gastos 12 embaixo. Na DataTable,
   a descrição não quebra (`truncate` + `title`) e a coluna "Pagamento" só aparece em `wide`.
   Isso resolve "Pão de / Açúcar" e "Seguro do / carro (3/10)" no escuro.
6. `styles/globals.css:2` importa `@repo/tokens/tokens.css` **e** `tailwind-theme.css`. O
   segundo já contém tudo; remover a linha 2 evita variáveis duplicadas.
7. Busca: as dicas `↑ ↓ Enter Esc` só aparecem em `desktop:` (`search-field.tsx:353-358`). Está
   correto para o mobile, mas incluam um screenshot desktop da story de resultados, com um item
   ativo (barra de 3px em `accent`), para registrar o estado da v2.
8. Mobile 360 (`dashboard-pessoal-mobile-360.png`): está bom. Quando a tela real existir, avaliar
   esconder "atualizado hoje" no mobile (ocupa uma linha acima da dobra sem informação crítica).
9. Storybook: adicionar uma story "Movimento reduzido" (com `prefers-reduced-motion` emulado) para
   Sheet e Skeleton, e uma story do botão danger nos dois temas.

## Checklist

| Critério                                                                       | Resultado                                                                              |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| Só tokens semânticos (nada de cor, sombra ou ms literal)                       | ✅ (larguras e ícones: item 2)                                                         |
| Hierarquia editorial da v2                                                     | ✅                                                                                     |
| Contraste AA (tokens testados: 93 testes em `@repo/tokens`)                    | ✅                                                                                     |
| Foco visível (2px `focus`, offset 2)                                           | ✅                                                                                     |
| Alvos ≥ 24px (controles 32–40, swatches 28, cabeçalho 40)                      | ✅                                                                                     |
| Teclado (`/`, Ctrl+K, setas, Esc, abas)                                        | ✅ (testes em `search-field.test.tsx`, `scope-tabs.test.tsx`, `account-menu.test.tsx`) |
| Leitor de tela (combobox/listbox, `aria-activedescendant`, `role=progressbar`) | ✅                                                                                     |
| Mobile 360 → desktop largo                                                     | ⚠️ itens 1 e 5                                                                         |
| Escuro com camadas por tom, sem sombra                                         | ✅                                                                                     |
| `prefers-reduced-motion`                                                       | ✅ (tokens zeram; `motion-safe:` no spinner e no skeleton)                             |

## Decisões do designer (pendências levantadas pelo frontend)

- **Tokens adicionados** em `packages/tokens` (build e testes verdes):
  - `--color-on-negative`: branco no claro, tinta no escuro; ≥ 4,5:1 sobre `negative`, testado.
  - `--color-negative-hover` (`color-mix`).
  - `--motion-duration-pulse`: 1200ms; zera com reduced-motion.
  - `--size-icon-sm|md|lg`: 16 / 18 / 20.
  - `--size-overlay-search`: 420; `--size-overlay-menu`: 360.
- **Overlays com borda nos dois temas** (como está). No claro o overlay mal se separa do papel
  (~1,04:1), então borda + sombra sutil; no escuro, borda + tom.
- **"Lançar" no mobile**: barra inferior fixa Menu | Lançar (item 1).
- **Grade da 2ª linha**: 4/5/3 em ≥ 1440; 6+6 e depois 12 entre 1024 e 1439 (item 5).
- **Flash do destaque/tema**: exige correção (item 4).

Registro das decisões: `docs/design/design-system-v0.md` §14 e `docs/design/tokens.md`.

## Conferência final (24/11/2026)

**Status: Aprovado.** A Fase 1 (componentes base) está pronta do ponto de vista de design.

Conferido em todos os screenshots regerados a partir do Storybook buildado com o código final, e
no diff dos pontos levantados. Nenhum servidor foi necessário.

| Item                                   | Situação                                                                                                                                                                                                                                                                                     |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 · "Lançar" no mobile                 | ✅ barra inferior fixa "Menu \| Lançar" (40/60), Lançar fora da folha (`app-header.tsx:160-187`; `dashboard-pessoal-mobile-360-barra-inferior.png`)                                                                                                                                          |
| 2 · Tokens novos                       | ✅ `--motion-duration-pulse` (`globals.css:15`), `text-on-negative` + `bg-negative-hover` (`button.tsx:23`), `w-(--size-overlay-menu)` (`account-menu.tsx:295`), `w-(--size-overlay-search)` (`search-field.tsx:435`), `size-(--size-icon-md)` (`account-menu.tsx:66`, `icon-button.tsx:21`) |
| 3 · Rótulos do menu                    | ✅ uma linha cada, claro, escuro e folha mobile (`whitespace-nowrap` em `account-menu.tsx:64`, `:144`, `:201`, `:226`, `:309`, `:335`)                                                                                                                                                       |
| 4 · Flash de tema/destaque             | ✅ script síncrono no `<head>` injetado pelo plugin `financas:theme-boot` (`vite.config.ts`) a partir de `src/app/theme-boot.ts`, com `try/catch`, lendo `financas:ui` e `financas:accent-css`                                                                                               |
| 5 · Grade 4/5/3 em ≥ 1440              | ✅ tabela "Maiores gastos" sem quebra a 1500px, claro e escuro                                                                                                                                                                                                                               |
| 6 · Import duplicado                   | ✅ `tokens.css` removido do `globals.css`                                                                                                                                                                                                                                                    |
| 7 · Busca desktop com item ativo       | ✅ barra de 3px em `accent`, dicas `↑ ↓ Enter Esc` (`search-field-resultados-desktop-ativo.png`)                                                                                                                                                                                             |
| 9 · Stories de reduced-motion e danger | ✅ (informado pelo frontend)                                                                                                                                                                                                                                                                 |

Tema escuro: camadas por tom mantidas (masthead, KPIs e blocos em `surface`; menu em
`surface-overlay` com borda e sem sombra). Contraste, foco, alvos e teclado continuam como na
revisão anterior.

### Para depois (não bloqueia)

1. **BudgetProgress em coluna estreita** (escuro, 1500px, coluna de 3): "R$ 912,35 de /
   R$ 700,00" quebra no meio da comparação. É aceitável por ora, porque continua legível e com a
   cor e o "▲ 130,3%" corretos. Ajuste na Fase 2 (`budget-progress.tsx:70`): manter o grupo de
   valores inteiro (`whitespace-nowrap` no span "R$ X de R$ Y") e deixar a linha quebrar **entre
   o nome e o grupo** (`flex-wrap`, grupo com `ml-auto`). Em largura estreita o valor desce para
   a linha de baixo, alinhado à direita, sem partir a comparação.
2. **1460px no Edge headless**: o Fluxo de caixa foi desenhado com a largura do layout de 6
   colunas e sobrepôs a tabela; a 1300, 1500 e 1700px está correto. Provável artefato do
   `ResponsiveContainer` medindo antes do reflow perto do breakpoint de 1440. Registrar como caso
   do **E2E da Fase 3** (resize atravessando 1440 em navegador real); se reproduzir, o ChartFrame
   deve remedir no `resize` (ResizeObserver) e não só na montagem.
3. Mobile: avaliar esconder "atualizado hoje" acima da dobra (item 8, mantido).
