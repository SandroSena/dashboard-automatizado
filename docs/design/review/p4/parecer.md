# Parecer de design: P4 (variação da média por dia e régua com a parte do casal)

**Veredito final: Aprovado.** A 1ª rodada foi "aprovado com ajustes": os ajustes A1–A4 foram feitos, e as
decisões do usuário sobre Q1 e Q3 foram implementadas e conferidas (2ª rodada, A5–A7). Não há
pendência que bloqueie.

Revisora: designer-ux-ui · 2026-11-25 · branch `feat/p4-media-e-regua`.
Origem: pendência P4 de `docs/design/review/fase-7/parecer.md`.

Decisões do usuário:

- a variação da "Média por dia" compara com o **mês anterior inteiro**, no pessoal e no casal;
- a régua continua visível com "Com a minha parte do casal" (gastos pessoais + 50% do casal vs
  receitas pessoais);
- Q1 → **não comparar** quando o mês anterior foi o 1º mês de uso do contexto, ou seja, quando não há
  nenhum lançamento antes do dia 1 do mês anterior. A variação só aparece **a partir do 3º mês de
  uso** (ADR 0025, seção P4);
- Q3 → os KPIs também mostram "N vezes o valor de out/26" a partir de +100%.

Capturas: `docs/design/review/p4/`, 52 PNGs (1440 e 360, claro e escuro; `historico-*` e
`primeiro-mes-*`), todas regeradas depois da 2ª rodada. O banco das capturas é o
`finance_fase7`, com as mesmas regras do seed, por isso o pessoal aparece como +29,3% e não
+34,7%. As telas marcadas "simulado" trocam por rota só a resposta da API, como já era feito no
"na frente".

## Por tela

| #   | Tela (capturas)                                                                   | Parecer           | Observações                                                                                                                                                                              |
| --- | --------------------------------------------------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Destaques pessoal (`historico-destaques-*`)                                       | **Aprovado**      | Dado real: `↗ +29,3% vs out/26 · em 25 dias`, em vermelho, com "Outubro inteiro: R$ 275,81 por dia". A conta fecha. Usa o mesmo `DeltaText` dos KPIs e segue o PDF da fase 7.            |
| 2   | Média caindo (`historico-destaques-media-caindo-*`, simulado)                     | **Aprovado (A3)** | `↘ −4,8%` em verde, com a média anterior coerente (R$ 374,52). Substitui a captura antiga, que mostrava números que não batiam.                                                          |
| 3   | Casal real (`historico-casal-destaques-*`)                                        | **Aprovado**      | Pela regra nova (Q1), outubro foi o 1º mês do casal. Por isso não há comparação e a linha "Média por dia" não aparece; a média segue na nota da estimativa. Some o "+860,7%" enganoso.   |
| 4   | Casal no 3º mês (`historico-casal-destaques-media-caindo-*`, simulado)            | **Aprovado**      | `↘ −12,0% vs out/26 · em 25 dias` / "Outubro inteiro: R$ 70,43 por dia". Mesmo desenho do pessoal.                                                                                       |
| 5   | Casal "vezes" (`historico-casal-destaques-vezes-*`, simulado)                     | **Aprovado (A1)** | `↗ 2,5 vezes a média de out/26`, com "Outubro inteiro: R$ 24,79 por dia". Seta e vermelho mantidos. No 360, "· em 25 dias" cabe na mesma linha.                                          |
| 6   | KPIs "vezes" (`historico-kpis-vezes-*`, simulado)                                 | **Aprovado (Q3)** | O Gasto mostra `↗ 2,5 vezes o valor de out/26`, em vermelho e com o mesmo peso dos outros KPIs. Cabe na coluna em 1440 e em 360, nos dois temas. Os outros KPIs seguem em % / p.p. / R$. |
| 7   | 1º mês (`primeiro-mes-*`)                                                         | **Aprovado**      | Sem comparação, como antes. Nenhuma seta inventada.                                                                                                                                      |
| 8   | Régua consolidada (`*-consolidado-regua-*`, `*-consolidado-painel-*`)             | **Aprovado (A2)** | Mesmo lugar e mesmo estilo da régua pessoal, na base dos KPIs consolidados. No 360, quebra intencional em "O MÊS ATÉ AQUI" / "COM A SUA PARTE DO CASAL".                                 |
| 9   | Régua consolidada na frente (`historico-consolidado-regua-na-frente-*`, simulado) | **Aprovado**      | Ícone de atenção em `warning`, texto neutro e nada vermelho (como na fase 7).                                                                                                            |

### Repetição da média no casal

"Média de R$ 61,98 por dia no casal." aparece na nota da estimativa e de novo na linha "Média por
dia". **Aprovado como está.** A nota explica como a estimativa foi feita, e o pessoal faz o mesmo
desde a fase 7.

### Percentuais enormes

- **Regra do produto (Q1, na API):** quando o mês anterior está incompleto, não há comparação. Isso
  resolve a origem do problema: uma base pequena porque o uso começou no meio do mês.
- **Formatação (front):** a partir de +100%, o percentual vira "N vezes" nos Destaques e nos KPIs,
  com o mesmo helper `formatChangeAsTimes`. Não é regra de negócio: a razão vem pronta da API.

## Ajustes (A)

| #   | O quê                                                                                                                                                                                                                                    | Onde                                                                                                                                 |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| A1  | "N vezes a média de out/26" a partir de +100%. Leitor de tela: "2,5 vezes a média de outubro, R$ 24,79 por dia (desfavorável)". `DeltaText` ganhou `label`. Depois o front unificou com `formatChangeAsTimes`.                           | `apps/web/src/components/dashboard/month-blocks.tsx`, `apps/web/src/components/ui/kpi-stat.tsx`, `apps/web/src/lib/format/number.ts` |
| A2  | Título da régua no celular: o qualificador vai inteiro para a 2ª linha. O "·" fica só para o leitor de tela, e o nome acessível é o mesmo em todos os tamanhos.                                                                          | `apps/web/src/features/overview/components/month-ruler.tsx`                                                                          |
| A3  | Captura "media-subindo" (números incoerentes) trocada por "media-caindo".                                                                                                                                                                | `apps/web/e2e/fase7-capturas.desktop-only.spec.ts`                                                                                   |
| A4  | Manual, 1ª rodada: legenda do consolidado com a régua; captura `visao-geral-consolidado` refeita e recorte ampliado.                                                                                                                     | `docs/manual/`                                                                                                                       |
| A5  | Capturas da 2ª rodada: casal no 3º mês (caindo), casal "vezes" e KPIs "vezes", todas simuladas por rota. O helper `householdAverage` monta um `previousAverage` coerente.                                                                | `apps/web/e2e/fase7-capturas.desktop-only.spec.ts`                                                                                   |
| A6  | Manual, 2ª rodada:<br>• a regra "a partir do 3º mês de uso, quando já existe um mês completo para comparar" entra nos Destaques do pessoal e do casal;<br>• o "N vezes" entra nos KPIs e nos Destaques.                                  | `docs/manual/src/manual-do-usuario.html` (p. 15, 16, 20 e 33 do PDF)                                                                 |
| A7  | Manual: a figura dos Destaques não mostrava a variação que o texto descreve. Refiz `visao-geral-1440-claro.png` e o recorte `painel-dias-destaques`, que agora mostra "↗ +29,3% vs out/26". Os destaques numerados não mudaram de lugar. | `docs/manual/capturas/`                                                                                                              |

`check.mjs` não aponta problemas. O PDF do manual foi regerado (41 páginas). `pnpm check` passou.

## Pendências (não bloqueiam)

- **Q2, resolvida sem mudança:** a figura `recortes/casal-blocos.png` (casal sem a linha "Média por
  dia") agora está **coerente** com a regra. No seed, novembro é o 2º mês do casal, e o texto diz
  "a partir do 3º mês".
- **Observação:** as capturas que eu não precisava trocar (escuro, petróleo, casal, dia aberto,
  editar painel) foram mantidas como estavam aprovadas. Só mudaram `visao-geral-1440-claro` e
  `visao-geral-consolidado-1440-claro`, mais os recortes delas.

## Checagens (WCAG 2.2 AA e dataviz)

- **Contraste do texto da variação** (`--color-positive`/`--color-negative`, 600 em `text-body-sm`):

  | Token      | Claro, sobre `bg` / `surface` | Escuro, sobre `bg` / `surface` |
  | ---------- | ----------------------------- | ------------------------------ |
  | `positive` | 5,96 / 6,28                   | 9,39 / 8,79                    |
  | `negative` | 5,99 / 6,31                   | 7,56 / 7,08                    |

  Tudo ≥ 4,5:1 (1.4.3).

- **Não depende só de cor (1.4.1):** há seta ↗/↘ e sinal +/− ("vezes" sempre vem com ↗). O leitor de
  tela recebe a frase inteira com "(favorável)/(desfavorável)", e os fragmentos visuais ficam
  `aria-hidden`.
- **Tokens:** nenhum valor literal. Números com `tabular-nums`.
- **Reflow 360 (1.4.10):** `flex-wrap` na variação, e o título da régua quebra de propósito. Sem
  rolagem horizontal.
- **Foco e teclado:** não há elemento interativo novo. **Motion:** nenhum.
- **Consistência:** os KPIs e os Destaques usam o mesmo componente e o mesmo helper. O formato bate
  com o PDF da fase 7 ("−4,8% vs out/26").
- **Privacidade:** a régua consolidada usa só `consolidated.pace`, que é da sessão. A variação do
  casal vem do `daily` no contexto do casal. Nada pessoal do outro membro aparece.
