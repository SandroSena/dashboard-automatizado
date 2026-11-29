# 0022 — "Editar painel": lista ordenada com larguras fixas e dnd-kit (não react-grid-layout)

**Status:** Aceito · 2026-11-24

## Contexto

Fase 5 (personalização): cada pessoa escolhe **quais blocos** aparecem na visão geral, **em que
ordem** e **com que largura** — no painel pessoal e no do casal, um layout por pessoa e por
contexto. O contrato já existia (`GET/PUT /api/dashboard/layout`: `version: 1` e uma lista
`widgets[{ id, visible, size }]`).

A proposta visual (`fase5-editar-painel.pdf`, PDF de opções fora do repositório) comparou duas abordagens:

- **A — lista ordenada, larguras fixas:** os blocos formam uma fila; cada um escolhe Pequeno
  (1/3), Médio (2/3) ou Grande (linha inteira) numa grade de 12 colunas; o último bloco de cada
  linha estica para fechá-la (nunca há buraco); altura automática; no celular, 1 coluna (só ordem
  e mostrar/ocultar, a largura fica guardada).
- **B — grade livre:** posição e tamanho (inclusive altura) livres, arrastando e puxando o canto.

O usuário aprovou a **A** com todas as recomendações do designer (WCAG 2.2 AA: 2.5.7 alternativa
ao arrastar, 2.5.8 alvos ≥ 24px, 2.4.7 foco visível; motion pelos tokens `--motion-*`).

A stack prevista no agente de front citava `react-grid-layout` (RGL) para o grid.

## Decisão

1. **Abordagem A.** O layout é uma lista; a grade é **CSS grid comum** (12 colunas no desktop,
   2 partes no tablet, 1 coluna no celular). Funções puras em
   `apps/web/src/lib/dashboard-layout/layout.ts` normalizam o salvo (ids desconhecidos ignorados,
   faltantes no fim e visíveis, largura inválida volta ao padrão) e calculam as linhas
   (`packRows`: quem não cabe desce; o último da linha estica; na edição, o espaço esticado
   aparece tracejado).
2. **`@dnd-kit/core` 6.3.1 + `@dnd-kit/sortable` 10.0.0 + `@dnd-kit/utilities` 3.2.2** (estáveis)
   para **arrastar com ponteiro e toque** (toque longo na alça no celular), com anúncios em pt-BR
   para leitor de tela e transição pelos tokens `--motion-*` (zera com "reduzir movimento").
3. **Teclado e botões são nossos, por índice:** na alça, Espaço pega, setas movem uma posição,
   Espaço solta e Esc desfaz; botões Subir/Descer (32px no desktop, 40px no celular) fazem o
   mesmo sem arrastar. Cada passo é anunciado ("Próximas parcelas, movido para a posição 3 de 7.
   Espaço solta, Esc cancela."). Numa lista de 7 blocos, "anterior/seguinte" é o movimento certo
   — o `KeyboardSensor` do dnd-kit move por coordenadas na tela, o que numa fila com larguras
   diferentes é imprevisível (e não é testável em jsdom).
4. Edição em **rascunho local**: nada vai ao servidor antes de "Salvar painel"; Cancelar/sair da
   página com mudanças pede confirmação (`useBlocker` do TanStack Router + `beforeunload`);
   "Restaurar padrão" não pergunta e oferece "Desfazer" por 10 s.
5. **Não** usar `react-grid-layout`.

## Por que dnd-kit e não react-grid-layout

| Critério                 | dnd-kit (com A)                                                       | react-grid-layout (B)                                               |
| ------------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------- |
| O que resolve            | Só "pegar e soltar" numa lista; a grade é CSS                         | Posição **e** tamanho em grade absoluta (x, y, w, h)                |
| Teclado / leitor de tela | Anúncios e instruções prontos; teclado por índice simples de fazer    | Sem suporte; teria de ser feito do zero                             |
| Celular                  | Sensor de toque (toque longo); a edição funciona igual                | Costuma ser desligado; edição só no computador                      |
| Contrato                 | Exatamente o atual (ordem, visível, tamanho) — nada muda na API/banco | Coluna, linha, largura e altura por faixa de tela → contrato v2     |
| Bloco novo no futuro     | Entra no fim da fila                                                  | Precisa achar lugar vago em cada arranjo                            |
| Buracos                  | Impossíveis (o último da linha estica)                                | Aparecem com facilidade                                             |
| Testes                   | É uma lista: funções puras + Testing Library                          | Colisões, alturas e vários arranjos                                 |
| Peso                     | ~core + sortable, sem dependências de layout                          | Inclui `react-draggable`/`react-resizable`; CSS próprio a tematizar |

## Consequências

- O agente de front deixa de listar `react-grid-layout` como parte da stack (fica registrado
  aqui; o arquivo do agente pode ser atualizado quando o usuário aprovar).
- Altura não é escolhida: cada linha fica com a altura do bloco mais alto e os outros se alinham
  pelo topo.
- O conteúdo de cada bloco se adapta à largura real (ex.: Fluxo de caixa 4/6/12 meses; Maiores
  gastos sem a coluna de pagamento no Pequeno; Para onde foi o dinheiro com 6 maiores + "Outras"
  no Pequeno). Somas continuam vindo da API; "Outras" só agrupa para exibir.
- No casal: "Saldo do acerto" fixo no topo, Membros e "Sair do casal" fixos no fim (fora do
  layout); blocos do casal só Metade (6 colunas) ou Inteira.
- Se um dia a grade livre (B) for pedida, é um ADR novo com contrato `version: 2`.
