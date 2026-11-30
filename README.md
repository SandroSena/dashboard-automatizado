<div align="center">

<img src="apps/web/public/icon-192.png" alt="Ícone do Finanças" width="96" height="96" />

# Finanças

**Seu dinheiro e o do casal, contados com calma.**

Dashboard financeiro pessoal e do casal, com lançamentos em linguagem natural pelo Claude.
Você escreve _"gastei 45 no iFood ontem"_ e o gasto aparece no painel.

[![Produção](https://img.shields.io/badge/produção-online-1e5099?style=flat-square&logo=vercel&logoColor=white)](https://financas-familia-sena.vercel.app)
![Node](https://img.shields.io/badge/Node-24_LTS-5fa04e?style=flat-square&logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-5-000000?style=flat-square&logo=fastify&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-4169e1?style=flat-square&logo=postgresql&logoColor=white)
![MCP](https://img.shields.io/badge/Claude-MCP-d97757?style=flat-square&logo=anthropic&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-workspaces-f69220?style=flat-square&logo=pnpm&logoColor=white)
[![CI](https://img.shields.io/github/actions/workflow/status/SandroSena/dashboard-automatizado/ci.yml?branch=main&style=flat-square&label=CI&logo=githubactions&logoColor=white)](https://github.com/SandroSena/dashboard-automatizado/actions/workflows/ci.yml)
[![Licença MIT](https://img.shields.io/badge/licença-MIT-6b7280?style=flat-square)](LICENSE)

[Funcionalidades](#-funcionalidades) ·
[Lançar pelo Claude](#-lançar-pelo-claude) ·
[Como rodar](#-como-rodar-localmente) ·
[Arquitetura](#%EF%B8%8F-arquitetura) ·
[Documentação](#-documentação) ·
[Segurança](#-segurança)

</div>

---

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/manual/capturas/visao-geral-1440-escuro.png" />
  <img src="docs/manual/capturas/visao-geral-1440-claro.png" alt="Visão geral do mês: saldo, ritmo do mês, para onde foi o dinheiro, orçamento, previsto do mês, dias do mês e lançamentos recentes" />
</picture>

## 🧠 Destaques técnicos

- **Lançamento por linguagem natural via MCP:** o Claude lança, corrige e consulta pelo servidor
  MCP do próprio app (23 tools), autenticado com **OAuth 2.1 + PKCE** ou token pessoal.
- **Privacidade garantida pelo banco:** além do escopo vindo da sessão, o Postgres aplica **Row
  Level Security forçado**, e a API conecta com um papel sem `BYPASSRLS`. Um usuário nunca vê o
  pessoal do outro, nem por engano no código.
- **Arquitetura hexagonal:** domínio, casos de uso, infraestrutura e interfaces separados; a tela,
  a API e o MCP chamam os mesmos casos de uso, com o contrato único em Zod.
- **Dinheiro em centavos inteiros** (`bigint` e um tipo `Money`), nunca ponto flutuante.
- **1.507 testes automatizados:** 1.208 unitários e de componente e 299 de integração contra
  Postgres real (migrações, autenticação, RLS e isolamento), mais E2E com Playwright.
- **[28 decisões de arquitetura](docs/adr/README.md)** registradas em ADRs.

## ✨ Funcionalidades

|                                 |                                                                                                                                                                                                    |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 🗣️ **Lançar conversando**       | Pelo Claude (claude.ai, celular, desktop ou Claude Code): "paguei 120 de luz", "mercado 230,50 no casal", "TV de 2.400 em 10x".                                                                    |
| 📊 **Painel "Mês em foco"**     | Quanto sobrou até agora, medidor do mês, ritmo com estimativa do fim do mês, para onde foi o dinheiro, orçamento, calendário dos dias, evolução e próximas parcelas — do mais urgente ao contexto. |
| 💑 **Espaço do casal**          | Despesas compartilhadas divididas 50/50, quem pagou, saldo acumulado ("Laura deve R$ X para você") e registro de acerto.                                                                           |
| 🔒 **Privacidade de verdade**   | O que é pessoal só o dono vê. Nenhuma tela, total ou resposta do Claude mostra os dados pessoais da outra pessoa.                                                                                  |
| 💳 **Parcelas e meses futuros** | "10x" vira 10 lançamentos mensais ligados; veja a compra inteira, as próximas parcelas e os meses que vêm pela frente. Edite só uma parcela, esta e as próximas, ou todas.                         |
| 🔁 **Gastos recorrentes**       | Aluguel, Netflix, Spotify: despesas de valor fixo lançadas sozinhas todo mês, no dia da cobrança, até você cancelar. O bloco "Previsto do mês" mostra o que ainda vai cair e como o mês termina.   |
| 🏦 **Banco em cada lançamento** | Bradesco, Itaú, Nubank ou Outros nos lançamentos pessoais, com filtro na lista e o bloco "Gastos por banco" no painel.                                                                             |
| 🎯 **Orçamentos e categorias**  | Limite por categoria com aviso quando passa, 16 cores prontas ou cor personalizada.                                                                                                                |
| 🔎 **Busca rápida**             | <kbd>/</kbd> ou <kbd>Ctrl</kbd>+<kbd>K</kbd> procura em todos os lançamentos visíveis para você.                                                                                                   |
| 🧩 **Painel personalizável**    | Arraste, esconda e redimensione os blocos no modo "Editar painel".                                                                                                                                 |
| 🌗 **Tema claro e escuro**      | Com cor de destaque à escolha. Funciona do celular (360 px) ao monitor grande.                                                                                                                     |
| 🔑 **Tokens pessoais e OAuth**  | Conecte o Claude com login OAuth 2.1 ou com um token pessoal (com escopo só leitura, se quiser).                                                                                                   |

<table>
  <tr>
    <td width="50%"><img src="docs/manual/capturas/casal-1440-claro.png" alt="Espaço do casal com saldo e gastos por pessoa" /></td>
    <td width="50%"><img src="docs/manual/capturas/compra-parcelada-1440-claro.png" alt="Compra parcelada inteira em painel lateral" /></td>
  </tr>
  <tr>
    <td align="center"><sub>💑 Espaço do casal: quem pagou, saldo e acerto</sub></td>
    <td align="center"><sub>💳 A compra parcelada inteira</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/manual/capturas/lancar-preenchido-1440-claro.png" alt="Formulário de lançamento" /></td>
    <td width="50%"><img src="docs/manual/capturas/editar-painel-1440-claro.png" alt="Modo editar painel" /></td>
  </tr>
  <tr>
    <td align="center"><sub>➕ Lançar pelo formulário</sub></td>
    <td align="center"><sub>🧩 Editar painel</sub></td>
  </tr>
</table>

<div align="center">
  <img src="docs/manual/capturas/visao-geral-360-claro.png" alt="Visão geral no celular" width="280" />
  <br /><sub>📱 No celular</sub>
</div>

## 🤖 Lançar pelo Claude

O app expõe um servidor **MCP** (Model Context Protocol) em `/mcp`. O Claude chama as mesmas regras
de negócio da API, sempre com as permissões de quem está falando.

```text
# exemplo de conversa
Você:   gastei 45 no iFood ontem
Claude: Lancei R$ 45,00 em Restaurantes e delivery, ontem (24/11), no seu pessoal.

Você:   mercado 230,50 no casal, paguei eu
Claude: Lancei R$ 230,50 em Mercado no casal, pago por você. Cada um fica com R$ 115,25.
```

**Conectar no claude.ai / celular:** Personalizar → Conectores → adicionar conector personalizado com
`https://financas-familia-sena.vercel.app/mcp` e entrar com a sua conta.

**Conectar no Claude Code:**

```bash
claude mcp add --transport http financas https://financas-familia-sena.vercel.app/mcp \
  --header "Authorization: Bearer fin_pat_…"
```

<details>
<summary>🧰 As 23 tools disponíveis</summary>

| Tool                                                                         | O que faz                                                               |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `add_transaction`                                                            | Lança receita ou despesa (pessoal com banco, ou do casal; com parcelas) |
| `update_transaction` / `delete_transaction`                                  | Corrige ou apaga um lançamento (uma parcela, as próximas ou todas)      |
| `add_recurring` / `list_recurring` / `update_recurring` / `cancel_recurring` | Gastos recorrentes de valor fixo (nunca receitas ou contas variáveis)   |
| `list_transactions` / `search_transactions`                                  | Lista e procura lançamentos                                             |
| `get_installment_purchase`                                                   | Mostra a compra parcelada inteira                                       |
| `get_summary`                                                                | Resumo do mês                                                           |
| `get_balance_status`                                                         | Saldo acumulado pessoal: mês atual e o próximo (status financeiro)      |
| `get_starting_balance` / `set_starting_balance` / `clear_starting_balance`   | Ponto de partida do saldo acumulado (ver, definir, remover)             |
| `list_categories`                                                            | Categorias disponíveis                                                  |
| `create_category` / `rename_category` / `delete_category`                    | Categorias pessoais de quem fala                                        |
| `set_budget`                                                                 | Define o orçamento de uma categoria                                     |
| `list_households` / `get_household_balance`                                  | Casal e saldo do acerto                                                 |
| `register_settlement`                                                        | Registra um acerto entre o casal                                        |

Frases reais em pt-BR e os argumentos esperados ficam testados em
[`packages/mcp/test/fixtures/frases.json`](packages/mcp/test/fixtures/frases.json).

</details>

## 🚀 Como rodar localmente

**Pré-requisitos:** Node 24, pnpm (via `corepack enable`), Docker e Git.

```bash
# 1. Dependências
corepack enable
pnpm install

# 2. Variáveis de ambiente
cp .env.example .env
#    preencha BETTER_AUTH_SECRET (openssl rand -base64 32) e SIGNUP_ALLOWLIST

# 3. Banco local (Postgres no Docker)
pnpm db:up
pnpm db:migrate
pnpm db:seed          # cria Sandro e Laura, um casal e dados de exemplo

# 4. Subir web (:5173) e API (:3000)
pnpm dev
```

Abra <http://localhost:5173> e entre com `sandro@exemplo.com` ou `laura@exemplo.com`,
senha `senha-dev-financas`.

<details>
<summary>📜 Todos os comandos</summary>

| Comando                               | O que faz                                                 |
| ------------------------------------- | --------------------------------------------------------- |
| `pnpm dev`                            | Web (Vite) e API (Fastify) em paralelo                    |
| `pnpm check`                          | Lint + formatação + tipos + testes unitários (sem Docker) |
| `pnpm test:integration`               | Testes da API contra Postgres real (requer `pnpm db:up`)  |
| `pnpm --filter @repo/web test:e2e`    | Testes ponta a ponta com Playwright (Edge)                |
| `pnpm db:migrate` / `db:rollback [n]` | Aplica ou reverte migrações                               |
| `pnpm db:seed`                        | Dados de exemplo em pt-BR (só banco local)                |
| `pnpm db:backup`                      | Backup `pg_dump` do banco local em `backups/`             |
| `pnpm db:migrate:prod`                | Migra o banco de produção (manual, antes do deploy)       |
| `pnpm --filter @repo/web icons`       | Regera os ícones do app a partir dos SVGs                 |

</details>

## 🏗️ Arquitetura

```mermaid
flowchart LR
    U[👤 Navegador] -->|HTTPS| V
    C[🤖 Claude<br/>claude.ai, celular, Claude Code] -->|OAuth 2.1 / token| V
    subgraph V [Vercel · mesma origem]
        W[SPA React 19 + Vite<br/>apps/web]
        A[Função Fastify em gru1<br/>apps/api: /api e /mcp]
        S[Vercel Schedules<br/>rotina diária]
    end
    W -->|/api, cookie de sessão| A
    A --> UC[Casos de uso<br/>domínio hexagonal]
    M[packages/mcp<br/>23 tools] --> UC
    A --> M
    S --> DB
    UC -->|AccessScope da sessão| DB[(PostgreSQL no Neon<br/>São Paulo · RLS forçado)]
```

```text
apps/web          React 19 + Vite + TanStack Router/Query + Tailwind v4 + Recharts
apps/api          Node 24 + Fastify, hexagonal: domain / application / infra / interfaces
packages/shared   Schemas Zod + tipos: o contrato único entre front, API e MCP
packages/mcp      Tools MCP (SDK v2), montadas na API em /mcp
packages/tokens   Design tokens tipados → variáveis CSS + tema Tailwind
packages/config   tsconfig compartilhados
docs/adr          28 decisões de arquitetura
docs/design       Design system "Tinta & Papel" e pareceres das revisões
docs/manual       Fonte HTML do guia, do manual e da documentação técnica (PDFs na Release)
```

### 🛡️ Princípios que não se negociam

- **Privacidade:** transação pessoal só é visível ao dono. O que é compartilhado são só as despesas do casal.
- **O escopo vem da sessão,** nunca do cliente. O Postgres repete a regra com **Row Level Security**, e a API conecta com um papel sem `BYPASSRLS`.
- **Dinheiro em centavos inteiros** (`bigint`), nunca ponto flutuante.
- **Datas civis** no fuso `America/Sao_Paulo`; "hoje" vem de um relógio único.
- **Casal:** só despesas, sempre 50/50, saldo acumulado contando só o que tem data até hoje.

### 🧱 Tecnologias

| Camada     | Escolha                                                                                                                             |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Front-end  | React 19, Vite, TanStack Router e Query, React Hook Form, Zustand, Radix UI, Tailwind v4, Recharts, dnd-kit                         |
| Back-end   | Node 24, Fastify 5, Zod + OpenAPI, Drizzle ORM, Better Auth (argon2id, OAuth 2.1 com PKCE)                                          |
| IA         | Model Context Protocol (SDK v2, Streamable HTTP)                                                                                    |
| Banco      | PostgreSQL 17 no Docker (dev) e 18 no Neon em São Paulo (produção)                                                                  |
| Hospedagem | Vercel (web + API na mesma origem, função em `gru1`) e Vercel Schedules para a rotina diária (limpeza e lançamento dos recorrentes) |
| Qualidade  | Vitest, Testing Library, MSW, Playwright, ESLint 10 (com jsx-a11y), Prettier, commitlint                                            |

## 🧪 Testes

- **Unitários e de componente** (Vitest + MSW): rodam em `pnpm check`, sem Docker.
- **Integração** contra Postgres real: migrações, autenticação, RLS e isolamento entre usuários e casais.
- **Ponta a ponta** (Playwright): lançar, casal e acerto, autorização OAuth, desktop e celular de 360 px.

O [CI](.github/workflows/ci.yml) roda `pnpm check` e a integração (com um Postgres de serviço) em
todo PR e na `main`. O E2E fica fora do CI por enquanto: depende do Edge instalado e do banco com
seed, então roda localmente.

## ☁️ Deploy

Projeto único na Vercel (SPA + função da API em `gru1`) com Postgres no Neon (`aws-sa-east-1`).
Migrações rodam **manualmente antes do deploy**, nunca no build. Cada PR ganha um preview com banco
próprio. Passo a passo em [`docs/deploy.md`](docs/deploy.md).

## 📚 Documentação

|                                                                                                                                   |                                                                    |
| --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 📘 [Guia de instalação](https://github.com/SandroSena/dashboard-automatizado/releases/download/v1.0.0/guia-de-instalacao.pdf)     | Do zero até usar: ambiente local, Vercel + Neon, conectar o Claude |
| 📗 [Manual do usuário](https://github.com/SandroSena/dashboard-automatizado/releases/download/v1.0.0/manual-do-usuario.pdf)       | Passo a passo com capturas de todas as telas                       |
| 📙 [Documentação técnica](https://github.com/SandroSena/dashboard-automatizado/releases/download/v1.0.0/documentacao-tecnica.pdf) | Arquitetura, dados, segurança, testes e como evoluir               |
| 🧭 [Decisões de arquitetura](docs/adr/README.md)                                                                                  | Os 28 ADRs, do monorepo ao status financeiro                       |
| 🎨 [Design system](docs/design/design-system-v0.md)                                                                               | Tokens, componentes e regras visuais do "Tinta & Papel"            |
| 🔌 [Contrato OAuth do MCP](docs/mcp-oauth-contract.md)                                                                            | Como o conector do Claude se autentica                             |

## 🔐 Segurança

Escopo vindo da sessão, RLS forçado, CSRF por `Origin`, rate limit, tokens guardados só como hash,
OAuth 2.1 com PKCE, CSP com hash e cadastro fechado por allowlist. Para relatar uma falha, use o
relato privado do GitHub, como descrito em [`SECURITY.md`](SECURITY.md).

## 🤝 Como contribuir

1. Crie um branch a partir de `main`.
2. Faça mudanças pequenas e rode `pnpm check` (e `pnpm test:integration` se mexeu na API).
3. Commits em [Conventional Commits](https://www.conventionalcommits.org/pt-br/), validados por hook.
4. Abra um PR. O preview da Vercel sobe sozinho para você testar.

Nunca edite uma migração já aplicada: crie uma nova.

## 💡 Sobre o projeto

Projeto pessoal, feito para o dia a dia de um casal e como portfólio. Foi desenvolvido com o
**[Claude Code](https://claude.com/claude-code)** em fases pequenas: **agentes** com papéis
definidos (design UX/UI, front-end e back-end, em [`.claude/agents/`](.claude/agents)) e
**skills** com o conhecimento do projeto (domínio financeiro, banco, segurança, MCP, design system
e outras, em [`.claude/skills/`](.claude/skills)). Toda decisão de produto passou por mim antes,
cada tela foi aprovada pelo agente de design antes de ficar pronta e cada decisão técnica virou
um ADR. A documentação técnica conta como isso foi feito.

## 📄 Licença

[MIT](LICENSE) © 2026 Sandro Sena. As skills de terceiros em `.claude/skills/` mantêm as
licenças de origem (ver [`THIRD_PARTY.md`](.claude/skills/THIRD_PARTY.md)).

<div align="center">
<br />
<sub>Feito em pt-BR, com cuidado, por Sandro e Laura. 🇧🇷</sub>
</div>
