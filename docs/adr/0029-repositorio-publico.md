# 0029 — Repositório público: histórico limpo, artefatos fora do git e CI obrigatório

**Status:** Aceito · 2026-11-29 (decisões do usuário; complementa 0014, 0017 e 0020)

## Contexto

O projeto nasceu num repositório privado e passou a servir também de portfólio, então o código
precisava ficar público. Uma auditoria do código e do histórico de todos os branches não achou
segredos, mas achou três problemas:

- **Dados que não deveriam ser públicos no histórico**: um PDF de opções de design embutia a
  captura de outro painel, com valores, e os commits tinham o e-mail pessoal do autor.
- **Peso**: o `.git` tinha 479 MB. O código e os textos somavam cerca de 26 MB no histórico; o
  resto eram PNGs de revisão de design, PDFs de opções e várias versões dos PDFs do manual.
- **Faltava o básico de um projeto aberto**: CI, licença, política de segurança e proteção da
  `main`.

Reescrever o histórico e fazer force push no mesmo repositório não resolveria: o GitHub mantém as
refs dos pull requests (`refs/pull/*`) apontando para os commits antigos, e um force push não as
apaga.

## Decisão

1. **Repositório novo com o histórico reescrito.** O histórico foi reescrito com `git filter-repo`
   num clone separado: saíram os caminhos pesados e o arquivo com a captura, e o e-mail dos commits
   virou o endereço noreply do GitHub. Só a `main` foi para um repositório novo, com o mesmo nome. O
   antigo foi renomeado para `dashboard-automatizado-privado` e continua privado, como arquivo dos 29
   PRs originais. Números de PR e hashes citados antes desta data são de lá.
2. **Artefatos fora do git** (`.gitignore`):
   - **PDFs do manual** (`docs/manual/*.pdf`): vão como anexos de uma **GitHub Release**. Ao
     regerar, publica-se uma release nova; o README aponta para `releases/latest`. O HTML-fonte em
     `docs/manual/src/` continua versionado.
   - **PDFs de opções de design** (`docs/design/opcoes/*.pdf`) e **PNGs de revisão**
     (`docs/design/review/**/*.png`, `apps/web/e2e/.capturas/`): continuam sendo gerados para as
     decisões, mas ficam locais. Os pareceres (`parecer.md`) seguem versionados.
   - **Capturas do manual** (`docs/manual/capturas/`) seguem no git, porque o manual e o README
     dependem delas, só na versão atual e otimizadas com pngquant.
3. **CI obrigatório** (`.github/workflows/ci.yml`): em todo PR e na `main`, o job `check` (lint,
   Prettier, typecheck e unitários) e o job de integração contra um Postgres de serviço (mesma
   imagem e credenciais de teste do `docker-compose.yml`). Actions fixadas por SHA, permissão só de
   leitura e execuções antigas canceladas. O E2E fica fora: depende do Edge e do banco com seed.
4. **`main` protegida**: só por PR, com os dois jobs verdes, sem force push nem exclusão, valendo
   também para administradores. Secret scanning com push protection, relato privado de
   vulnerabilidades (`SECURITY.md`) e alertas do Dependabot ligados.
5. **Dependências**: Dependabot semanal (npm com minor e patch agrupados, e GitHub Actions),
   ignorando o que é fixado de propósito (major do TypeScript — ADR 0017 —, Better Auth, SDK MCP e
   `@vercel/schedules`). Quando um alerta está numa dependência indireta que o pacote-pai trava, o
   Dependabot não consegue atualizar; a correção é um **override** em `pnpm-workspace.yaml`,
   comentado e removido quando o pai atualizar.
6. **Licença MIT.** As skills de terceiros em `.claude/skills/` mantêm as licenças de origem
   (`THIRD_PARTY.md`).
7. **O que nunca é enviado**, agora que tudo é público: arquivos `.env`, URLs de banco com senha,
   tokens e chaves reais, e-mails pessoais, valores ou lançamentos reais e capturas da produção.
   Capturas só com o seed fictício, com tokens tarjados. O diff é revisado antes de cada envio.

## Consequências

- O `.git` caiu de 479 MB para 18 MB, e o histórico público não tem a captura nem o e-mail pessoal
  (exceto o commit de merge do primeiro PR, criado antes de o GitHub estar configurado para usar o
  noreply).
- O histórico anterior ao repositório novo não está no público; quem quiser o contexto de uma
  decisão antiga tem os ADRs, os pareceres de design e a linha do tempo da documentação técnica.
- O projeto Vercel foi reconectado ao repositório novo; variáveis, domínio e banco não mudaram.
- Mudar a `main` passa a exigir PR e CI verde, inclusive para o dono.
- `pnpm test` roda um pacote por vez (`--workspace-concurrency=1`), para a suíte do web não disputar
  CPU com a da API na máquina local.
- Overrides ativos: `zod` (via `@vercel/schedules`), `path-to-regexp`, o `esbuild` do
  `@esbuild-kit` (drizzle-kit), `glob` e `minimatch` (Storybook). Revisar a cada atualização desses
  pacotes-pai.

## Alternativas descartadas

- **Force push no mesmo repositório**: as refs dos PRs continuariam expondo os commits antigos até
  um pedido ao suporte do GitHub.
- **Git LFS para PDFs e PNGs**: tiraria o peso do histórico, mas manteria os artefatos atrelados ao
  repositório e com cota de armazenamento; anexos de release e arquivos locais bastam.
- **Manter os PDFs do manual versionados**: cada regeneração somava 3 a 13 MB ao histórico.
