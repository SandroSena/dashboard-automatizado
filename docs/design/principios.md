# Princípios de design — Finanças

Valem para qualquer direção visual escolhida (as propostas em PDF ficaram fora do repositório; a escolhida está em `tokens.md`). Quando dois princípios
entrarem em conflito, vence o que aparece primeiro na lista.

## 1. Privacidade é visível

Cada tela deixa claro de quem são os dados: **Pessoal** ou **Casal**, sempre com o seletor à
vista. No espaço do casal aparecem só despesas do casal, e a interface diz isso com todas as
letras ("Seus gastos pessoais continuam só seus"). Nenhum total, gráfico, texto ou resultado de
busca pode sugerir dados pessoais do outro membro: a busca do cabeçalho só procura lançamentos
existentes de quem está logado e do casal — nunca cria nem interpreta frases.

_Origem: regra inegociável 1 do produto; GOV.UK ("seja claro sobre o que acontece com os dados")._

## 2. O número é o protagonista

O valor vem antes do gráfico, e o gráfico vem antes da decoração. KPIs grandes, sempre em
algarismos tabulares, formatados em BRL (`R$ 1.234,56`), com a variação em relação ao mês
anterior. Cada bloco abre com uma frase que já responde à pergunta ("Você guardou R$ 3.566,53").

_Origem: Apple HIG (clareza, deferência ao conteúdo); skill `dataviz-financeiro`._

## 3. Acessível por padrão, não por ajuste

WCAG 2.2 AA é o piso: contraste de 4,5:1 para texto e 3:1 para elementos gráficos, nos dois
temas e para qualquer cor de destaque que o usuário escolher. Foco sempre visível, alvos de pelo
menos 24×24 px, teclado em tudo (inclusive para mover widgets) e nunca só cor para dar
informação: receita e despesa também têm sinal (+/−) ou ícone, e membros do casal têm rótulo.

_Origem: GOV.UK Design System e Det Fælles Designsystem (acessibilidade antes de tudo); Carbon
(regras de contraste por camada)._

## 4. Calmo com dinheiro

Finanças geram ansiedade. Cores semânticas são reservadas para o que importa (passou do
orçamento, despesa, receita); o resto é neutro. Motion curta e com propósito, sempre respeitando
`prefers-reduced-motion`. Nada de alarmes vermelhos para variações pequenas, nem de gamificação.

_Origem: Salesforce Lightning (kinetics com propósito); Fluent 2 (cor de marca usada com
moderação)._

## 5. Fale como gente

Português do Brasil, frases curtas, sem jargão ("Para onde foi o dinheiro", não "Distribuição de
despesas por centro de custo"). Fale com quem está logado pelo nome — "Boa tarde, Sandro", sempre
o `display_name` da sessão — e, no casal, do ponto de vista de quem vê ("Laura deve R$ 612,35
para você"). Datas como `24 nov`, `novembro de 2026` e `nov/26`. Estados vazios
convidam à ação ("Lance seu primeiro gasto"); erros dizem o que aconteceu e como resolver.

_Origem: Spectrum (voz e copy); GOV.UK (linguagem simples)._

## 6. Seu painel, suas regras — dentro de um sistema

O usuário escolhe a cor de destaque, o tema e a ordem dos widgets. O sistema garante que
qualquer combinação continue legível: tokens semânticos derivados em OKLCH com contraste
verificado, cores dos membros fixas e cores de categoria estáveis em todos os gráficos.

_Origem: Material Design 3 (cor dinâmica); Atlassian (tokens semânticos); Mozilla Protocol
(tokens como pacote)._
