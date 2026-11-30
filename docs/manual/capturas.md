# Capturas e figuras dos três PDFs

Fontes em `docs/manual/src/` (`guia-de-instalacao.html`, `manual-do-usuario.html`,
`documentacao-tecnica.html`). Os PDFs saem em `docs/manual/*.pdf` (fora do git) e são publicados como anexos da
[Release v1.0.0](https://github.com/SandroSena/dashboard-automatizado/releases/tag/v1.0.0).

## Como trocar uma figura

Cada captura no HTML é um `<div class="shot" data-cap="<arquivo>.png">`. Ao gerar o PDF, o
`manual.js` procura **`docs/manual/capturas/<arquivo>.png`** e usa o arquivo se ele existir. Se
não existir, usa o caminho indicado em `data-fallback` (hoje nenhum HTML usa). Se não
houver nenhuma das duas, aparece o quadro tracejado **"Captura pendente"** com o nome do arquivo.

Ou seja: para trocar uma figura, é só salvar o arquivo com o nome certo em
`docs/manual/capturas/` e gerar de novo:

```
powershell -NoProfile -ExecutionPolicy Bypass -File docs\manual\tools\build.ps1
node docs/manual/tools/check.mjs            # transbordo, contraste e capturas pendentes
```

O `build.ps1` gera em duas passadas, porque a primeira descobre o número de página de cada
capítulo para o sumário. Ele usa o Edge e Python com `pypdf`.

Destaques (círculos numerados, retângulos, setas) são posicionados em % da imagem. Quem refizer
uma captura que já tem destaques precisa manter a mesma largura e o mesmo estado da tela. Telas
de fora do app recebem os destaques e as tarjas depois que a captura chegar.

## Telas de fora do app: ilustrações (decisão do usuário, 25/11/2026)

O usuário decidiu não capturar as 12 telas de serviços de fora (Docker Desktop, Vercel, Neon,
claude.ai, app do Claude no celular). No lugar, há **ilustrações próprias em HTML/CSS** (classe
`.illo`, estilos `.mock-*` em `manual.css`), fiéis à estrutura das telas reais, sem logos nem dados
reais (`financas-exemplo.vercel.app`, `seu-usuario`, senhas `••••`), com moldura tracejada,
legenda começando com "Ilustração." e os destaques numerados dos passos.

O mecanismo de troca continua: se um dia existir `capturas/<arquivo>.png`, o `manual.js` usa a
imagem e remove o desenho e o "Ilustração." da legenda (os destaques do desenho somem junto).

| Arquivo (se um dia houver captura) | Ilustração de                                                                     | Documento |
| ---------------------------------- | --------------------------------------------------------------------------------- | --------- |
| `guia-docker-desktop.png`          | Docker Desktop aberto, rodapé "Engine running"                                    | Guia      |
| `guia-docker-containers.png`       | Containers: grupo `financas` com `postgres-1` e `postgres-test-1` em Running      | Guia      |
| `guia-vercel-importar.png`         | New Project: Framework Preset Other, Environment Variables, Deploy                | Guia      |
| `guia-neon-projeto.png`            | Criar banco Neon pela Vercel, região São Paulo (sa-east-1)                        | Guia      |
| `guia-neon-conexao.png`            | Janela de conexão: Branch, Database, Role, Connection pooling, endereço           | Guia      |
| `guia-vercel-variaveis.png`        | Settings → Environment Variables (formulário com Sensitive e lista)               | Guia      |
| `guia-vercel-deploy.png`           | Deployment: Ready, Domains, menu ⋯ (Redeploy)                                     | Guia      |
| `guia-claude-conectores.png`       | claude.ai Personalizar → Conectores, Adicionar → Adicionar conector personalizado | Guia      |
| `guia-claude-url.png`              | Diálogo do conector personalizado: Nome, URL, Continuar, Cliente OAuth, Adicionar | Guia      |
| `guia-claude-celular.png`          | App do Claude no celular: + → Conectores com Finanças ligado                      | Guia      |
| `claude-conversa-desktop.png`      | claude.ai: "gastei 45 no iFood ontem" → "Lançado: R$ 45,00 · …"                   | Manual    |
| `claude-conversa-celular.png`      | Celular: "gastei 200 no mercado, conta do casal" → "… · pago por você"            | Manual    |

As respostas do Claude nas conversas usam o texto real de `add_transaction`
(`packages/mcp/src/tools.ts`, `createdText`): `Lançado: R$ 45,00 · Restaurantes e delivery ·
24/11 · Pessoal` e `Lançado: R$ 200,00 · Mercado · 25/11 · Casal (Casa) · pago por você`.

**Pendências: zero** (app e usuário).

## Capturas do app: prontas e revisadas (25 arquivos, 25/11/2026)

As 23 pedidas mais 2 extras (`lancar-preenchido`, `excluir-parcela`) foram aprovadas pelo
designer. Em escala 2 (desktop 2880 px, celular 720 px). **Todas aprovadas, nenhuma recusada.**

Recortes e tarjas: `tools/recortes.json` lista, por captura, o recorte e as tarjas (coordenadas em
px do original). `node docs/manual/tools/recortes.mjs` gera `capturas/recortes/*.png`, com a tarja
**pintada na imagem** (o PDF nunca embute o original). O HTML usa os recortes.

| Captura (original)                                                                 | Uso no PDF                                         | Observação do designer                                                                              |
| ---------------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `convite-criar-1440-claro.png`                                                     | `recortes/convite-criar.png` (topo)                | **Tarja no código do convite.** Recorte tira o resto do painel (que mostrava Laura como ex-membro). |
| `token-criado-1440-claro.png`                                                      | `recortes/token-criado.png` (só o diálogo)         | **Tarja no token** (fica só o prefixo `fin_pat_…`, que a própria lista de tokens mostra).           |
| `lancar-preenchido-1440-claro.png`                                                 | `recortes/lancar-preenchido.png` (diálogo)         | Extra. Formulário antes de enviar.                                                                  |
| `lancar-confirmacao-1440-claro.png`                                                | `recortes/lancar-confirmacao.png` (canto)          | Só o aviso "Despesa lançada" (a janela já fechou); texto do manual ajustado.                        |
| `lancar-parcelas-1440-claro.png`                                                   | `recortes/lancar-parcelas.png` + destaque          | "Valor total" e o texto de 10 lançamentos.                                                          |
| `editar-lancamento-1440-claro.png`                                                 | `recortes/editar-lancamento.png` + destaques       | Mostra "Parcela 3 de 10: as alterações valem só para esta parcela."; texto ajustado.                |
| `excluir-parcela-1440-claro.png`                                                   | `recortes/excluir-parcela.png`                     | Extra. "Só esta parcela / Esta e as próximas" (só ao excluir).                                      |
| `filtro-mes-1440-claro.png`                                                        | `recortes/filtro-mes.png`                          | Recorte à direita.                                                                                  |
| `ver-tabela-1440-claro.png`                                                        | `recortes/ver-tabela.png`                          | Recorte do bloco.                                                                                   |
| `menu-conta-1440-claro.png`                                                        | `recortes/menu-conta.png`                          | E-mail do seed (exemplo), não precisa de tarja. Tema Automático é o padrão.                         |
| `visao-geral-consolidado-1440-claro.png`                                           | `recortes/visao-geral-consolidado.png` (topo)      |                                                                                                     |
| `visao-geral-360-claro.png`                                                        | `recortes/visao-geral-360.png` (topo)              | Sem o balão.                                                                                        |
| `casal-laura-360-claro.png`                                                        | `recortes/casal-laura-360.png` (topo)              | Sem o balão; "Você deve R$ 612,35 para Sandro".                                                     |
| `acerto-1440-claro.png`                                                            | `recortes/acerto.png` + destaques                  |                                                                                                     |
| `categoria-nova-1440-claro.png`                                                    | `recortes/categoria-nova.png` + destaques          | Ponto nas cores usadas e aviso novo: pendência do parecer `fase-5-cores` resolvida.                 |
| `categoria-nova-360-claro.png`                                                     | inteira                                            |                                                                                                     |
| `claude-tokens-1440-claro.png`                                                     | `recortes/claude-tokens.png`                       | URLs aparecem como `localhost`: legenda explica que no app publicado é o endereço do seu site.      |
| `sair-casal-confirmar-1440-claro.png`                                              | `recortes/sair-casal-confirmar.png`                |                                                                                                     |
| `casal-ex-membro-1440-claro.png`                                                   | `recortes/casal-ex-membro.png` (acertos + membros) |                                                                                                     |
| `excluir-conta-1440-claro.png`                                                     | `recortes/excluir-conta.png`                       | Estado fora do casal; o manual diz que o botão só aparece fora do casal.                            |
| `entrar-1440-claro.png`                                                            | `recortes/entrar.png` (formulário)                 | A tela inteira deixava o formulário pequeno demais no papel.                                        |
| `criar-conta-1440-claro.png`                                                       | `recortes/criar-conta.png` (formulário)            | Senha mascarada.                                                                                    |
| `entrar-360-claro.png`, `criar-conta-360-claro.png`, `convite-abrir-360-claro.png` | inteiras                                           | Convite: título real "Sandro convidou você" (texto ajustado).                                       |

## Fase 6: parcelas e meses futuros (12 capturas, 25/11/2026)

Feitas pelo teste "fase 6" do `apps/web/e2e/manual.desktop-only.spec.ts` (banco descartável, dados
do seed; o teste cria um "Sofá" 6x do casal pago pela Laura e apaga no fim). Aprovadas pelo
designer. As capturas antigas não foram refeitas, com duas exceções: `filtro-mes` (agora com
"Próximos meses") e `editar-lancamento` (agora com o quadro "Ver a compra inteira").

| Captura (original)                     | Uso no PDF                                       | Observação                                                   |
| -------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------ |
| `filtro-mes-1440-claro.png`            | `recortes/filtro-mes.png` + destaques            | Grupos Próximos meses / Este mês / Meses anteriores.         |
| `editar-lancamento-1440-claro.png`     | `recortes/editar-lancamento.png` + destaques     | Quadro "Parcela 3 de 10…" com "Ver a compra inteira".        |
| `painel-mes-futuro-1440-claro.png`     | `recortes/painel-mes-futuro.png` + destaques     | Fevereiro de 2027: aviso, "—" com motivo, tracejado.         |
| `proximas-parcelas-1440-claro.png`     | `recortes/proximas-parcelas.png` + destaques     | Bloco da Visão geral.                                        |
| `compra-parcelada-1440-claro.png`      | `recortes/compra-parcelada.png` + destaques      | Painel lateral (só o painel).                                |
| `compra-parcelada-360-claro.png`       | inteira                                          | Folha inferior no celular.                                   |
| `so-parcelados-1440-claro.png`         | `recortes/so-parcelados.png` + destaques         | Por compra, com "Falta pagar, ao todo".                      |
| `lancamentos-1440-claro.png`           | `recortes/lancamentos-topo.png` e `-cores.png`   | Página inteira; o recorte de cores mostra receita (+) verde. |
| `busca-compra-1440-claro.png` / `-360` | `recortes/busca-compra.png` + destaque / inteira | A compra num resultado só.                                   |
| `casal-saldo-ate-hoje-1440-claro.png`  | `recortes/casal-saldo-ate-hoje.png` + destaque   | "Acumulado até hoje (25 nov)… Parcelas futuras…".            |
| `sair-casal-futuras-1440-claro.png`    | `recortes/sair-casal-futuras.png` + destaques    | 409 de despesas futuras, só "Entendi".                       |

## Fase 7: painel "Mês em foco" (25/11/2026)

Feitas pelo `apps/web/e2e/manual.desktop-only.spec.ts`, que agora roda em portas próprias
(API :3108, web :5188) e em duas rodadas:

- `pnpm --filter @repo/web capture:manual`: seed com histórico;
- `MANUAL_MODE=primeiro-mes pnpm --filter @repo/web capture:manual`: banco só com o mês corrente,
  como em `fase7-db.ts`.

**Novas:** `visao-geral-1440-claro`/`-escuro`, `visao-geral-petroleo-1440-claro`, `casal-1440-claro`,
`dia-aberto`, `regua-na-frente` (resposta do resumo simulada com 92%), `editar-painel-1440`/`-360`,
`primeiro-mes-1440`/`-360`, `primeiro-mes-casal` e `selo-novo` (layout salvo antes da Fase 7).
Os recortes `painel-topo`, `painel-ritmo`, `painel-dias-destaques`, `dia-aberto`,
`primeiro-mes-topo`, `primeiro-mes-semanas`, `casal-blocos`, `selo-aviso` e `selo-blocos` estão em
`tools/recortes.json`.

**Refeitas, porque o painel mudou:** `filtro-mes`, `ver-tabela`, `visao-geral-consolidado`,
`visao-geral-360`, `casal-laura-360`, `painel-mes-futuro` e `proximas-parcelas`. As outras capturas
antigas foram mantidas.

As capturas do painel, do casal, do Editar painel, do tema escuro e do Petróleo deixaram de vir
das capturas de revisão da fase 5 (hoje fora do git) (a tabela abaixo vale para o que sobrou).

## Redesenho premium (26/11/2026): tudo recapturado

O redesenho premium (ADR 0026, design system §5, §6 e §21) mudou quase todas as telas, então
**todas as capturas do app foram refeitas** pelo `manual.desktop-only.spec.ts` (as duas rodadas)
e os recortes, destaques e textos do manual foram revistos. O spec agora espera as entradas
(`[data-entering]`) antes de capturar e, com `MANUAL_BOXES=<pasta fora do repo>`, grava as caixas
dos elementos de cada captura (px da imagem), usadas para calcular `tools/recortes.json` e as
posições dos destaques em vez de medir a olho.

**Novas capturas** (antes vinham das capturas de revisão da fase 5 (hoje fora do git) pelo `data-fallback`, que saiu
dos três HTML): `preferencias`, `lancar-1440`/`-360`, `categorias`, `categoria-personalizada`,
`orcamentos`, `sair-casal-bloqueado`, `autorizar-1440`/`-360` (pedido do claude.ai, sem o aviso
de programa local); e duas para o que é novo: `cabecalho-1024-claro` (a busca vira lupa abaixo de
1280px) e `lancamentos-dia-1440-claro` (Pessoal e casal: nenhuma aba marcada, a nota única do casal no alto da lista e
as somas "saiu · entrou"). As capas do guia e da técnica usam `capturas/visao-geral-1440-*.png`.

**Recortes novos:** `preferencias`, `autorizar`, `sair-casal-bloqueado`, `lancamentos-dia`,
`criar-conta-360` (o formulário, abaixo da marca) e `categoria-personalizada` (só o diálogo). Os
diálogos são recortados exatamente na borda (sem o véu nas laterais). A régua "na frente do
calendário" é capturada com folga de 24/16px em volta do medidor.

## Ilustrações feitas no próprio HTML (15)

Guia: o caminho em 3 etapas, a árvore `.env.example`/`.env`, os terminais (conferir versões,
baixar o projeto, banco local, migrar a produção, Claude Code) e o diagrama GitHub → Vercel ←
Neon. Manual: a conversa "Quando o Claude pergunta". Técnica: árvore do monorepo, camadas da
API, caminho de uma requisição, modelo de dados, as duas barreiras, sequência OAuth, deploy,
amostras de tokens (lidas do `tokens.css`) e a linha do tempo do projeto.

## Como capturar

**Telas do app:** feitas pelo spec Playwright do manual (escala 2, balão dispensado), salvas em
`docs/manual/capturas/`. Recorte e tarja novos: acrescente em `tools/recortes.json` e rode
`node docs/manual/tools/recortes.mjs`.

**Terminal e Claude Code:** sempre bloco de comando em texto (copiável, com o prompt desenhado),
nunca print de terminal.

## Banco nos lançamentos (28/11/2026)

Feitas pelo teste "banco: formulário, lançamento antigo, filtro e painel" do
`manual.desktop-only.spec.ts` (as duas rodadas foram refeitas, porque o formulário ganhou o campo
Banco, a lista ganhou o filtro e o painel ganhou o bloco):

| Captura                                                       | Uso no manual                                        |
| ------------------------------------------------------------- | ---------------------------------------------------- |
| `banco-erro-1440-claro.png`                                   | `recortes/banco-erro.png` ("Escolha o banco.")       |
| `banco-completar-1440-claro.png`                              | `recortes/banco-completar.png` (antigo, outubro)     |
| `banco-filtro-1440-claro.png`                                 | `recortes/banco-filtro.png` (filtro aberto)          |
| `banco-filtrado-1440-claro.png`                               | Reserva (lista com `banco=nubank`)                   |
| `banco-painel-1440-claro.png` / `-outubro-` / `-consolidado-` | Bloco "Gastos por banco" (recorte pelo próprio spec) |

O mesmo teste refaz as capturas do painel em `apps/web/e2e/.capturas/banco/` (fora do git) (`banco-painel-*`,
`banco-revisao-painel-*`). Recortes ajustados à janela mais alta: `lancar-preenchido`,
`lancar-parcelas`, `editar-lancamento`; `proximas-parcelas` passou a recortar só a coluna da
direita (o bloco divide a linha com "Gastos por banco").

## Editar parcelas em lote (29/11/2026)

Feitas pelo teste "lançar, parcelas e editar" do `manual.desktop-only.spec.ts` (rodada só desse
teste: `pnpm --filter @repo/web capture:manual -g "entrar como Sandro|lançar, parcelas e editar"`).
O banco do "Seguro do carro" volta para Nubank pela API depois do "salvar", para não mudar as
capturas da fase 6.

| Captura                                    | Uso no manual                                                    |
| ------------------------------------------ | ---------------------------------------------------------------- |
| `editar-parcelas-todas-1440-claro.png`     | `recortes/editar-parcelas-todas.png` (Itaú + Todas) + destaques  |
| `editar-parcelas-bloqueada-1440-claro.png` | `recortes/editar-parcelas-bloqueada.png` (valor mudado)          |
| `editar-parcelas-salvo-1440-claro.png`     | `recortes/editar-parcelas-salvo.png` ("10 parcelas atualizadas") |

`editar-lancamento` foi refeita (o formulário ganhou "Aplicar as alterações em") e o recorte
passou a pegar o diálogo inteiro (`[768, 208, 2112, 1792]`).

## Gastos recorrentes (29/11/2026)

Feitas pelo teste "recorrentes: lista, criar, valor, cancelar, gerado e casal" do
`manual.desktop-only.spec.ts`; a de cancelados, pelo teste "sair do casal…" (depois que a Laura
sai). A rodada inteira foi refeita, porque Lançamentos ganhou as abas "Lançamentos · Recorrentes"
e o formulário de lançar ganhou o atalho "Criar como recorrente". O Spotify (cobrado no dia da
rodada) e os recorrentes do casal são criados pela API no banco descartável.

| Captura                                       | Uso no manual                                          |
| --------------------------------------------- | ------------------------------------------------------ |
| `recorrentes-lista-1440-claro.png`            | `recortes/recorrentes-lista.png` + destaques           |
| `recorrentes-lista-360-claro.png`             | Reserva (celular)                                      |
| `recorrente-novo-1440-claro.png`              | `recortes/recorrente-novo.png` (Academia, dia 10)      |
| `lancar-recorrente-1440-claro.png`            | `recortes/lancar-recorrente.png` (atalho)              |
| `recorrente-valor-1440-claro.png`             | `recortes/recorrente-valor.png` ("O novo valor vale…") |
| `recorrente-cancelar-1440-claro.png`          | `recortes/recorrente-cancelar.png`                     |
| `recorrente-selo-1440-claro.png`              | `recortes/recorrente-selo.png` (selo na lista)         |
| `recorrente-gerado-1440-claro.png`            | `recortes/recorrente-gerado.png` (editor do gerado)    |
| `recorrente-ver-lancamentos-1440-claro.png`   | `recortes/recorrente-ver-lancamentos.png`              |
| `recorrentes-casal-1440-claro.png`            | `recortes/recorrentes-casal.png` ("Sua metade")        |
| `recorrente-casal-novo-1440-claro.png`        | Reserva ("Quem paga: Você")                            |
| `recorrentes-casal-cancelados-1440-claro.png` | Reserva (sair do casal cancela)                        |

Ajustes por causa das abas (130px a mais na captura): `lancamentos-topo`, `lancamentos-dia` e
`so-parcelados` cresceram 130px (destaques recalculados); `lancamentos-cores` e `banco-filtro`
desceram 130px; destaques da figura do Lançar (`lancar-1440`) e de `lancar-parcelas` acertados.

### Previsto do mês (29/11/2026)

`previsto-mes-1440-claro.png` e `previsto-mes-casal-1440-claro.png` (feitas pelo front) viram
`recortes/previsto-mes.png` (bloco pessoal, 3 destaques) e `recortes/previsto-mes-casal.png`
("Sua metade" e quem paga). Seção "Previsto do mês" (`#previsto`) na Visão geral do manual.

## Layout padrão do painel (29/11/2026)

O padrão do painel mudou (ADR 0025, revisão de 29/11): cada linha responde a uma pergunta e
Destaques vem guardado. Refeitas pelas rodadas `-g "entrar como Sandro|visão geral, menu|o painel
Mês em foco|fase 6:|banco: formulário|previsto do mês:"` e `MANUAL_MODE=primeiro-mes` (as outras
capturas não dependem da ordem dos blocos e ficaram).

- **Nova:** `destaques-1440-claro.png`, só o bloco, com Destaques mostrado apenas na resposta de
  `GET /api/dashboard/layout` (`showHighlightsInLayout`, nada é gravado), em tamanho Pequeno.
- **Recortes novos:** `painel-dia-a-dia` (Dias, Recentes e Gastos por banco; substitui
  `painel-dias-destaques`) e `casal-quem-pagou-semanas` (Quem pagou na largura inteira).
- **Recortes movidos:** `previsto-mes`, `previsto-mes-casal`, `primeiro-mes-semanas` (agora com a
  linha de Próximas parcelas ao lado), `selo-blocos`, `proximas-parcelas` (coluna da direita, lista)
  e `casal-blocos` (Ritmo, Por categoria, Últimas despesas e Dias). Destaques recalculados.
- **Gastos por banco:** o bloco divide a linha com Dias do mês, que é mais alto; o spec recorta
  até o fim do conteúdo (não da célula esticada), e as figuras mantêm 896×626 e 896×584.
- Legendas com data passaram para 29 nov. As capturas de revisão em `apps/web/e2e/.capturas/banco` e
  `recorrentes` que o spec também grava foram restauradas (são histórico).

## Status financeiro, ponto de partida e auditoria (29/11/2026)

Feitas pelo teste "status financeiro, ponto de partida e o celular" do
`manual.desktop-only.spec.ts`. As duas rodadas inteiras foram refeitas, porque o cabeçalho ganhou
"Status financeiro" no menu e a auditoria com as skills do Emil (PR #24 do repositório original) mudou o número grande do
painel (88px mais baixo), o menu e os filtros do celular. O teste lança um "Salário" de
R$ 11.000,00 com data 15/12 (o caso de uso do usuário), define o ponto de partida (31/08/2026,
tinha R$ 2.300,00), remove pelo diálogo e apaga o salário no fim.

Com o seed (hoje 29/11/2026), novembro é o mês em andamento e dezembro o próximo, **sem receita**
lançada: a captura mostra o aviso "Nenhuma receita lançada em dezembro ainda" e a frase "falta
R$ X, mas ainda termina positivo". A do salário mostra o mesmo cartão com o salário de 15/12.

| Captura                                 | Uso no manual                                                            |
| --------------------------------------- | ------------------------------------------------------------------------ |
| `status-financeiro-1440-claro.png`      | `recortes/status-topo.png`, `status-proximo.png`, `status-mes-a-mes.png` |
| `status-salario-1440-claro.png`         | `recortes/status-salario.png` (dezembro com o salário de 15/12)          |
| `status-financeiro-360-claro.png`       | `recortes/status-360.png` (o começo da página no celular)                |
| `status-ponto-1440-claro.png`           | `recortes/status-ponto.png` (pé com o ponto de partida)                  |
| `ponto-partida-1440-claro.png`          | `recortes/ponto-partida.png` (Preferências, antes de salvar)             |
| `ponto-partida-remover-1440-claro.png`  | `recortes/ponto-partida-remover.png` (confirmação)                       |
| `ponto-partida-removido-1440-claro.png` | `recortes/ponto-partida-removido.png` (aviso com Desfazer)               |
| `menu-celular-360-claro.png`            | inteira (menu em folha com o X)                                          |
| `lancamentos-filtros-360-claro.png`     | inteira ("Filtros (2)")                                                  |
| `filtros-folha-360-claro.png`           | inteira (a folha dos filtros)                                            |

Os destaques do capítulo novo foram calculados pelas caixas (`MANUAL_BOXES`), com 14px de folga
em x e 10px em y para a borda não cobrir o texto.

**Recortes ajustados** (comparando as capturas antigas com as novas, deslocamento vertical por
correlação): `painel-topo`, `primeiro-mes-topo`, `visao-geral-consolidado` e `painel-mes-futuro`
ficaram 88px mais baixos (destaques recalculados); `painel-ritmo`, `painel-dia-a-dia`,
`primeiro-mes-semanas`, `casal-blocos`, `casal-quem-pagou-semanas`, `selo-aviso`, `selo-blocos`,
`proximas-parcelas` e `convite-criar` (com a tarja) subiram 88px; `sair-casal-bloqueado` e
`casal-ex-membro` subiram 58 e 56px; `casal-saldo-ate-hoje` foi refeito (o número do saldo ficou
menor) e `busca-compra` andou 174px para a direita (o menu ficou mais largo). Destaques do topo
de todas as telas e da lupa em 1024px reposicionados. As capturas de revisão em
`apps/web/e2e/.capturas/` que o spec também grava foram restauradas (são histórico).

## A conta completa do Previsto do mês (29/11/2026, PR #27 do repositório original)

Feitas pelo teste "previsto do mês: painel pessoal, casal e com a parte do casal" do
`manual.desktop-only.spec.ts`, numa rodada só com ele e o login
(`-g "entrar como Sandro|previsto do mês:"`). Além do recorrente do dia 30 (pessoal e do
casal), o teste lança um "Fone de ouvido" em 3x no Nubank com a 1ª parcela em 30/11 (amanhã):
assim novembro mostra "Ainda vai cair · recorrentes e parcelas" e a divisão "Lançados com data
depois de hoje" + "Recorrentes" no painel. Tudo é apagado/cancelado no fim. Dezembro (o mês que
vem no seed) tem os recorrentes do seed, o curso, o seguro do carro (4/10) e o fone (2/3).

| Captura                                    | Uso no manual                                                      |
| ------------------------------------------ | ------------------------------------------------------------------ |
| `previsto-mes-1440-claro.png` (refeita)    | `recortes/previsto-mes.png` (bloco com as setas, 4 destaques)      |
| `previsto-mes-casal-1440-claro.png` (ref.) | `recortes/previsto-mes-casal.png` (Sua metade e quem paga)         |
| `previsto-painel-1440-claro.png`           | `recortes/previsto-painel.png` (dezembro, a conta e as listas)     |
| `previsto-painel-360-claro.png`            | inteira (a folha no celular, com o X)                              |
| `previsto-painel-corrente-1440-claro.png`  | `recortes/previsto-painel-corrente.png` (novembro, ainda vai cair) |
| `previsto-painel-casal-1440-claro.png`     | `recortes/previsto-painel-casal.png` (Casal \| Sua metade)         |
| `previsto-editor-1440-claro.png`           | `recortes/previsto-editor.png` ("← Previsto do mês")               |
| `previsto-ver-lancamentos-1440-claro.png`  | `recortes/previsto-ver-lancamentos.png` (Próximas parcelas aberta) |

Destaques calculados pelas caixas (`MANUAL_BOXES`). As capturas de revisão em
`apps/web/e2e/.capturas/recorrentes/` que o mesmo teste grava foram restauradas (são histórico).
