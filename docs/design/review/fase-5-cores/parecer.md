# Parecer de design — Cores das categorias, opção C (Fase 5)

Data: 25/11/2026 · Revisor: designer-ux-ui · Branch `design/fase-5-acabamentos`

**Resultado: APROVADO** (com o ajuste do item (d) já aplicado nesta revisão). Pendência não
bloqueante: recapturar `categoria-nova-*` para o manual mostrando o ponto nas amostras usadas e
o novo aviso.

## Base revisada

- 18 capturas desta pasta (360 e 1440, claro e escuro: categorias, nova categoria,
  Personalizada, aviso, Visão geral pessoal, Orçamentos).
- `apps/web/src/features/categories/components/category-color-field.tsx`,
  `apps/web/src/lib/category-marks.ts`, `apps/web/src/components/ui/data-table.tsx`,
  `packages/tokens/src/category-colors.ts`.

## Decisões do front

**(a) Grade 2×8 por matiz, quentes em cima, frias embaixo, Cinza por último — aprovada.**
Ordenar por matiz faz a pessoa achar "um verde" sem ler nomes, e o índice salvo não muda (só a
posição). 8 × 40px = 320px cabe em 360px com o respiro do sheet (confirmado em
`categoria-nova-360-*`). Cinza no fim, colado em "Sem cor", deixa clara a diferença entre cinza
cheio e vazado. Amora e Framboesa no fim da segunda linha seguem a roda (roxo → magenta), ok.

**(b) Anel de seleção e Pipette em "Personalizada" — aprovados.** O anel usa `ring-text` com
offset na cor da janela (vale para cores claras e escuras da paleta, inclusive o Cinza claro do
tema escuro); o nome da cor escolhida em texto ("Cor: Ocre") cobre a regra de nunca só cor.
A pipeta comunica "escolher qualquer cor" melhor que um arco-íris. Sugestão futura, não
bloqueante: com "Personalizada" marcada, pintar o círculo com a cor livre derivada.

**(c) Prévia claro/escuro com valores TS em variáveis inline — aprovada.** Os valores vêm de
`semanticColor()`/`deriveCategoryColor()` dos tokens (nada hard-coded) e a prévia é
`aria-hidden` (o nome da cor já está em texto). Um escopo `[data-theme]` aninhado no
`tokens.css` só se justificaria se outra tela precisar de prévia de tema; fica registrado como
alternativa, não como pendência.

**(d) Cor pronta já usada sem aviso — era o defeito real; ajuste aplicado.**
Pela regra §16, num mesmo gráfico ou lista duas categorias nunca dividem a cor: a de menor valor
(ou a que aparece depois) fica vazada. Sem aviso, a pessoa escolhe Verde e a categoria nasce
vazada. Feito em `category-color-field.tsx` (só UI/copy, sem mudar regra nem API):

1. **Aviso de cor repetida**, na mesma região `aria-live="polite"` dos outros avisos, sem
   bloquear salvar. Copy (função `takenColorText`):

   > Mercado já usa Ocre. Quando aparecem no mesmo gráfico ou lista, só uma fica colorida; a
   > outra fica vazada (sem cor). Ainda livres: Turquesa, Lavanda e Framboesa.

   Mais de uma: "Mercado e Pets já usam Ocre…". A frase "Ainda livres" dá a saída (GOV.UK:
   dizer o que fazer) e some quando não há cor livre. Não diz "a de menor valor" porque nas
   listas a ordem é alfabética; "só uma fica colorida" é verdade nos dois casos.

2. **Mesma cor livre** (hex idêntico ao de outra categoria) também é repetida e fica vazada:
   mostra o mesmo aviso ("Pets já usa essa cor…") no lugar do "Muito parecida com Pets", que
   seria impreciso.
3. **Amostras já usadas marcadas**: ponto no meio na cor da janela (`bg-surface-overlay`;
   contraste ≥ 3:1 garantido porque toda cor pronta tem ≥ 3:1 contra essa superfície — §17),
   `title` "Ocre — Já usada por Mercado" no ponteiro e `aria-describedby` "Já usada por Mercado"
   no leitor de tela (o nome acessível continua só "Ocre"). Dica no rodapé, só quando há cor
   usada: "Cores com um ponto no meio já são de outra categoria."
4. Teste novo em `apps/web/src/features/categories/categories.test.tsx` ("cor pronta já usada:
   amostra marcada com quem usa e aviso de que uma fica vazada"). `pnpm check` verde
   (web: 295 testes).

Registrado em `docs/design/design-system-v0.md` §17.

## Checklist

| Item                     | Situação                                                                                                                                                                                              |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tokens (nada hard-coded) | Ok — `bg-chart-*`, `surface-overlay`, `warning`, `--category-color` via `customCategoryColorCss`; prévia com valores dos tokens TS. `DEFAULT_CUSTOM_COLOR` é um valor inicial do seletor, não estilo. |
| Hierarquia               | Ok — legenda "Cor nos gráficos" → grade → Sem cor / Personalizada → nome da cor → prévia → avisos → dica.                                                                                             |
| Contraste AA             | Ok — todas as 16 ≥ 3:1 nas 4 superfícies dos dois temas (testes de tokens); cor livre ajustada por tema; texto do aviso em `text` sobre `surface-sunken`/`surface-raised`.                            |
| Foco visível             | Ok — `has-focus-visible:outline-focus` no rótulo da amostra; seletor nativo com `focus-ring`.                                                                                                         |
| Alvo ≥ 24px              | Ok — 40×40px por amostra.                                                                                                                                                                             |
| Teclado                  | Ok — grupo de rádios nativo (setas), "Personalizada" é rádio comum; seletor nativo abre com Enter.                                                                                                    |
| Leitor de tela           | Ok — `fieldset/legend`, nome da cor em cada rádio, "Já usada por …" como descrição, "Cor: …" e avisos em `aria-live="polite"`.                                                                        |
| 360px → desktop largo    | Ok — capturas 360 e 1440.                                                                                                                                                                             |
| Dark mode                | Ok — paleta escura própria, prévia nos dois temas.                                                                                                                                                    |
| Motion                   | Nada animado no campo.                                                                                                                                                                                |
| Nunca só cor             | Ok — nome da categoria sempre ao lado em gráficos/listas (Visão geral, Orçamentos, Categorias).                                                                                                       |

## Observações não bloqueantes

- **Consolidado pessoal** ("Com a minha parte do casal") mistura categorias pessoais e do casal;
  ali uma categoria do casal com a mesma cor de uma pessoal (que não seja a mesma categoria
  padrão — essas são unificadas por `systemKey`) fica vazada, e o aviso não sabe disso porque os
  vizinhos são só do mesmo contexto. Aceitável no v1; se incomodar, incluir as categorias do
  outro contexto no aviso com a copy "No consolidado, …".
- Ocre, Marrom e Bronze ficam próximos no claro (Mercado, Contas da casa, Pets em
  `categorias-360-claro.png`). É o limite já registrado em §17 (ΔE ≈ 0,09); o nome ao lado
  resolve. Não mexer na paleta agora.
- `categorias-360-claro.png`: a barra fixa "Menu / Lançar" aparece no meio da captura de página
  inteira — artefato do screenshot, não da tela.
