# Parecer de design — Fase 2 (autenticação e shell)

**Status: Ajustes necessários** — 3 bloqueantes, todos pequenos: borda dos campos e copy.
Depois deles, aprovado mediante conferência dos screenshots.

Revisado por: designer-ux-ui · 24/11/2026 · referências: `docs/design/design-system-v0.md`
(§11, §14, §15), `docs/design/tokens.md`, v2 aprovada.

Material: 28 screenshots em `docs/design/review/fase-2/` (entrar, criar conta, convite, erros,
visão geral pessoal/casal, preferências, menu da conta; desktop e 360px; claro e escuro) e o código
em `apps/web/src/features/{auth,overview,preferences}`, `app/layouts/app-shell.tsx`,
`components/ui/{text-field.tsx,form-alert.tsx,text-link.ts}`.

## O que está bom

- **Linguagem editorial mantida** nas telas de autenticação: régua de 2px, sobretítulo, título em
  Fraunces e frase da marca em itálico grande à esquerda. É bonito e sóbrio. No mobile, a coluna
  da marca some e o formulário ocupa a tela com botão em largura total (correto).
- **Erros** com ícone + título + texto, em `role="alert"` (`form-alert.tsx:40`), nunca só cor.
  Erros de campo têm ícone, `aria-invalid` e `aria-describedby` (`text-field.tsx:22`, `:64-65`).
  O requisito de senha (✓ / ○) mais a mensagem de erro está claro.
- **Copy dos erros é boa**: "E-mail ou senha inválidos — Confira os dados e tente de novo." (não
  revela qual dos dois); cadastro fechado explica o que fazer; convite informa o contexto.
- **Escuro por tom**: campos e painéis em `surface`/`raised`, menu em `overlay` com borda, sem
  sombra. Contraste dos textos ok.
- **Shell**: saudação real ("Boa tarde, Sandro"), casal do ponto de vista de quem vê, com aviso de
  privacidade com ícone. O menu da conta oculta itens sem tela (melhor que levar a um link morto).
- **Preferências**: tema e destaque como grupos de rádio com rótulo, descrição ("Tinta sobre papel"
  / "Papel sobre tinta") e estado selecionado visível; nome e e-mail só leitura, com aviso.
- **Mostrar senha** é `IconButton` de 36px com `aria-pressed` e `aria-controls`
  (`text-field.tsx:101-110`). Nenhuma cor, sombra ou duração literal nos arquivos novos (grep
  limpo).

## Bloqueantes (frontend-engineer)

1. **Contorno dos campos abaixo de 3:1 (WCAG 1.4.11).** `text-field.tsx:19` e `select.tsx:20`
   usam `border-border` (#d4d0c8 sobre o papel ≈ 1,4:1), e o preenchimento do campo quase não
   difere do fundo, então no claro o campo praticamente não tem limite visível (ver
   `entrar-desktop-claro.png`). O erro é do sistema: criei o token **`--color-border-input`**
   (claro #7e7a70, 3,95–4,22:1; escuro #747b87, 3,30–4,47:1; testado contra `bg`, `surface`,
   `surface-raised` e `surface-overlay`). Trocar para `border-border-input` nesses dois arquivos.
   Manter `hover:border-text-subtle`, `aria-invalid:border-negative` e o anel de foco.
2. **Jargão interno na interface.** Trocar:
   - `features/overview/routes/overview-route.tsx:30-31` — título **"Em breve por aqui"** e texto
     por bloco: "Assim que houver lançamentos, você vai ver…"
     - Resumo do mês: "…o saldo, os gastos e quanto você guardou neste espaço."
     - Para onde foi o dinheiro: "…seus gastos por categoria neste espaço."
     - Como evoluiu: "…a evolução de receitas e gastos mês a mês neste espaço."
     - Acerto entre vocês: "…quem deve quanto para quem neste espaço."
     - Gastos do casal: "…os gastos do casal por categoria e por pessoa neste espaço."
   - `overview-route.tsx:79` (manchete): **"Seu mês em números vai aparecer aqui."**
   - `app/layouts/app-shell.tsx:110-111` (toast de Lançar): título **"Lançar por aqui chega em
     breve"**, descrição **"Por enquanto, lance pelo Claude — por exemplo: “gastei 45 no iFood
     ontem”."**
3. **Copy com "(a)".** Usar forma neutra em vez de "(a)":
   - `features/auth/components/auth-screens.tsx:18` — "Bem-vindo(a) de volta" → **"Que bom ver
     você de novo"**.
   - `features/auth/components/sign-up-form.tsx:118` e `features/preferences/routes/preferences-route.tsx:97`
     — "Como quer ser chamado(a)" → **"Como podemos te chamar?"**; erro em `sign-up-form.tsx:27`
     → **"Diga como podemos te chamar, por exemplo “Laura”."** (atualizar
     `sign-up.stories.tsx:21` e testes que buscam o rótulo).

## Pode ficar para depois

4. `features/auth/components/auth-layout.tsx:36` — frase da marca: **"Seu dinheiro e o do casal,
   contados com calma."** (sem o "O" inicial; a frase em si está aprovada).
5. **Rate limit** em tom `warning`, não `error` (é bloqueio temporário, não erro de quem digitou).
   No screenshot o botão "Entrar" aparece mais escuro: se estiver `disabled`, use o estado
   disabled do Button (50%) e diga até quando ("Tente de novo em 15 minutos" já está no texto).
6. Radios de Preferências (`preferences-route.tsx:19`): o cartão pode manter `border-border`,
   mas o círculo do rádio não selecionado deve usar `border-input` (é ele que identifica o
   controle).
7. Mobile da Visão geral (`visao-geral-mobile-360-*.png`): na v2 a ordem é saudação → abas
   Pessoal/Casal; hoje as abas vêm antes da manchete. Preferir a ordem da v2. A barra inferior
   aparece no meio da captura de página inteira (artefato do screenshot de elemento fixo; conferir
   em dispositivo).
8. EmptyStates provisórios sem ação: aceitável enquanto não há dados. Na Fase 3 cada vazio
   ganha ação ("Lance seu primeiro gasto").

## Decisões pedidas

- **(a) "Os gráficos chegam na Fase 3"** → "Em breve por aqui" + "Assim que houver lançamentos,
  você vai ver … neste espaço." (bloqueante 2).
- **(b) Frase da marca** → aprovada, com ajuste: "Seu dinheiro e o do casal, contados com calma."
  (item 4).
- **(c) "Bem-vindo(a) de volta"** → "Que bom ver você de novo" (bloqueante 3). Regra geral
  registrada em `design-system-v0.md` §15: copy neutra em gênero, sem "(a)".
- **"Lançar" só com toast (provisório)** → **aceitável até a Fase 3**, com três condições: o botão
  continua visível e no mesmo lugar (desktop e barra inferior), o toast usa o texto do
  bloqueante 2 (aponta o caminho que já funciona: o Claude), e não fica com cara de erro (tom
  neutro).

## Checklist

| Critério                                                            | Resultado                                           |
| ------------------------------------------------------------------- | --------------------------------------------------- |
| Só tokens semânticos                                                | ✅ (após trocar a borda dos campos)                 |
| Hierarquia editorial                                                | ✅                                                  |
| Contraste AA texto                                                  | ✅                                                  |
| Contraste 3:1 de componentes (1.4.11)                               | ❌ → bloqueante 1                                   |
| Foco visível                                                        | ✅ (anel 2px; campo com foco e erro mostra os dois) |
| Alvos ≥ 24px (campos 40, botões 40, olho 36)                        | ✅                                                  |
| Teclado / leitor de tela (labels, `aria-describedby`, `role=alert`) | ✅                                                  |
| Mobile 360                                                          | ✅ (item 7 depois)                                  |
| Escuro por tom                                                      | ✅                                                  |
| Reduced-motion                                                      | ✅ (sem animação nova fora dos tokens)              |
| Copy pt-BR                                                          | ⚠️ bloqueantes 2 e 3                                |

Token adicionado nesta revisão: `--color-border-input` (`packages/tokens`, 101 testes verdes;
documentado em `tokens.md` e `design-system-v0.md` §15).

## Conferência final (24/11/2026)

**Status: Aprovado.** A Fase 2 (autenticação, shell, preferências, convite e busca) está pronta do
ponto de vista de design. O que sobra é de copy e refinamento, e não bloqueia.

Conferido nos screenshots novos (`convite-*`, `busca-resultados-desktop-*`,
`preferencias-nome-salvo-desktop-claro`, `lancar-toast-*`) e no código. A troca Marina → Laura foi
desconsiderada, como combinado.

| Item                    | Situação                                                                                                                                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 · Contorno dos campos | ✅ `border-border-input` em `text-field.tsx:19`, `select.tsx:20`, `search-field.tsx:378-379`, segmentados (`scope-tabs.tsx:72`, `account-menu.tsx:209`, `:330`) e rádio de Preferências (`preferences-route.tsx:56`) |
| 2 · Sem jargão          | ✅ "Em breve por aqui" + texto por bloco (`overview-route.tsx:60`), manchete "Seu mês em números vai aparecer aqui.", toast "Lançar por aqui chega em breve" (`app-shell.tsx:150`)                                   |
| 3 · Copy neutra         | ✅ "Que bom ver você de novo" (`auth-screens.tsx:18`), "Como podemos te chamar?" (`sign-up-form.tsx:118`, `display-name-form.tsx:94`)                                                                                |
| Depois 4–7              | ✅ frase da marca sem artigo, rate limit em `warning`, rádio com `border-input`, ordem saudação → abas no mobile                                                                                                     |

### Convite — copy aprovada

- **"Ana convidou você"** (título) + **"Para dividir as despesas do casal no Finanças."** —
  aprovados: frase direta, na voz de quem vê, sem jargão.
- Cartão "Casa da Ana · Convite de Ana · válido até 01 dez" e o aviso de privacidade ("No espaço do
  casal vocês veem só as despesas do casal, divididas meio a meio. Seus lançamentos pessoais
  continuam só seus.") — aprovados; é exatamente o princípio 1.
- **"Criar conta"** (primário) + **"Já tenho conta"** (secundário) — aprovados. No mobile, botões
  em largura total, empilhados (correto).
- Logado: **"Entrar no casal"** + "Você vai entrar como Bruno (bruno@exemplo.com)." — aprovado.
- Expirado: "Este convite expirou · Convites valem por alguns dias. Peça um link novo a quem
  convidou você." + "Ir para o Finanças" — aprovado.

### Corrigido no design system nesta conferência

- **`--color-accent-subtle` no escuro** misturava com `surface` (mais escura que o overlay), então
  o `<mark>` da busca sumia no escuro (`busca-resultados-desktop-escuro.png`). Agora a mistura é
  com `surface-overlay` a 30% (`packages/tokens/src/tokens/semantic.ts`), com teste de texto
  ≥ 4,5:1 e de destaque visível sobre o overlay nos dois temas. O frontend não precisa mudar nada:
  o `dist` foi regerado e a classe `bg-accent-subtle` continua a mesma.

### Para depois (não bloqueia)

1. **Toast provisório ao escolher um resultado da busca** (`app-shell.tsx:122-127`): hoje diz "A
   lista de lançamentos chega em breve / Por enquanto, a busca mostra aqui os lançamentos
   encontrados." A descrição é confusa (o usuário acabou de ver os resultados). Trocar por:
   - ao escolher um item: **"Abrir um lançamento chega em breve"** / **"Por enquanto, a busca
     mostra data, categoria e valor de cada resultado."**
   - em "Ver todos": **"A lista completa chega em breve"** / mesma descrição.
     Pode ficar até a tela de Lançamentos (Fase 3), quando os dois viram navegação real.
2. **Convite logado com a conta errada** (`invite-screen.tsx:112-114`): acrescentar depois da
   frase "Você vai entrar como…" o link **"Não é você? Entrar com outra conta"** (sai da sessão e
   volta para `/entrar` preservando o convite). Aceitar com a conta errada junta a pessoa errada ao
   casal. Prioridade alta para o início da Fase 3.
3. Botão "Salvar nome" desabilitado quando não há mudança (`preferencias-nome-salvo-desktop-claro.png`):
   correto; avaliar texto de apoio "Nada para salvar" só se aparecer dúvida em teste.
4. Itens anteriores ainda válidos: EmptyStates ganham ação na Fase 3; confirmar a barra inferior
   mobile em dispositivo real.
