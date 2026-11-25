# Parecer de design — Fase 5, acabamentos (1-3, 2-3, 3-2 e "sim")

Data: 25/11/2026 · Branch `design/fase-5-acabamentos` · Revisor: designer UX/UI

## Resultado: **Aprovado**

Sem ajustes obrigatórios. Ficam duas observações e um pedido de recaptura para o manual
(abaixo), nenhum deles bloqueia.

## O que foi conferido

Capturas `depois-*` desta pasta (1440, 800 e 360; claro e escuro), comparadas com as `antes-*`, e
o diff de `category-marks.ts`, `category-form.tsx`, `consent-screen.tsx`, `couple-space.tsx` e
`create-category.ts`.

### 1-3 — Cores das categorias

- Moradia, Mercado, Restaurantes e delivery, Transporte, Saúde, Lazer e Assinaturas ficam com as
  cores 1–7; Contas da casa com a 8; Outros, Educação, Compras, Pets, Viagem e Presentes ficam
  neutras e vazadas em `chart-other`. Isso aparece igual na lista de Categorias, em Orçamentos
  (800), em "Para onde foi o dinheiro" e em "Maiores gastos" (1440/360, claro e escuro).
- "Outros" deixou de ser marrom e ficou vazado (`depois-pessoal-1440-claro.png`, linha 2 do
  bloco), e o resto agora se chama **"Mais 2 categorias"**, vazado. Isso resolve a confusão
  "Outros" × "Outras" que havia na captura `antes-`.
- No formulário de categoria, as 8 cores e a opção "Sem cor" são rádios com `aria-label` (nome
  da cor), alvo de 40px (`size-10`) e foco visível com o anel padrão
  (`category-form.tsx:164-167`). O texto de ajuda explica o que é a opção vazada.
- Os tokens estão certos: `chartDotClass` / `categoryBarClass('other')`, sem cor literal.

### 2-3 — /autorizar com duas listas

- "O que ele poderá fazer" (✓) e "O que fica protegido" (✕) são seções separadas, cada uma com
  `h2` e `aria-labelledby` (`consent-screen.tsx:152-166`). O `sr-only` "Não poderá:" saiu, e o
  título da seção já dá o contexto ao leitor de tela.
- A seção protegida só aparece quando há casal (`view.partnerName`), como o PDF prometia.
- O layout funciona em 1440 e em 360, nos dois temas.

### 3-2 — Petróleo profundo e o "sim" (saldo na cor do texto)

- O saldo agora é `<strong>` semibold em `text-text` (`couple-space.tsx:474-480`). Nas capturas
  1440 claro e escuro, "Laura deve **R$ 612,35** para você" não se confunde mais com a cor do
  membro A.
- **Nenhuma tela do casal usa `--color-accent` para identificar pessoa.** Fiz um grep em
  `features/couple`, `components/charts` e `layout`. Pessoas usam sempre `member-a/b` mais
  rótulo ("Você", nome). Os únicos usos de destaque no casal são ações ("Registrar acerto",
  links "ver despesas") e o selo "criou o casal" (`members-panel.tsx:137`, `bg-accent-subtle`
  com texto em `text`, ou seja, um papel em texto e não uma identidade por cor).
- Os tokens do Petróleo estão em `packages/tokens` (detalhes e ΔE em `docs/design/tokens.md`).

## Decisões pedidas pelo front (fora do PDF)

1. **Categoria nova vem com "Sem cor" marcado: aprovado.** É coerente com a opção 3, porque
   as 8 cores já são das principais e dar cor nova repetiria uma delas. O servidor faz o mesmo
   (`create-category.ts`: `colorIndex ?? null`), então categorias criadas pelo Claude/MCP
   também nascem neutras. Quem quiser dá cor pela tela.
2. **"Os lançamentos pessoais de Laura: só Laura vê": aprovado.** Evita supor gênero. Repetir o
   nome é mais claro do que "só a pessoa vê". O texto vem de `display_name`, nunca de nome fixo.
3. **Mesma categoria padrão (mesma `systemKey`) no pessoal e no casal com a mesma cor na mesma
   lista: aprovado.** Para quem vê, é a mesma categoria. Se a segunda aparecesse vazada,
   pareceria outra categoria. Categorias personalizadas continuam identificadas pelo `id`, e duas
   categorias diferentes nunca dividem cor (`category-marks.ts`). Não há risco de privacidade,
   porque a lista só reúne categorias do próprio usuário e do casal dele.

## Observações (não bloqueiam)

- **Recaptura para o manual:** em `depois-casal-laura-360-claro.png` e `-escuro.png`, o
  balão "Novo · Monte o painel do seu jeito" cobre o saldo. O componente do saldo é o mesmo em
  todas as larguras, já está conferido em 1440 e o código está certo. Mesmo assim, antes de
  levar essas telas ao manual, refaça as duas capturas de Laura com o onboarding dispensado.
- Em 1440, no bloco Pequeno, "Mais 2 categorias" quebra em duas linhas, como já acontecia com
  "Restaurantes e delivery". Fica aceitável: o rótulo é curto e o valor continua alinhado.
- A cor 7 (cinza-azulado, Assinaturas) é preenchida e o neutro é vazado. A diferença está na
  forma, não só no tom, então o requisito "nunca só cor" continua atendido.
