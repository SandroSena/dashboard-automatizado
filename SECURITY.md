# Segurança

## Como relatar uma falha

Encontrou uma vulnerabilidade? **Não abra uma issue pública.** Use o
[relato privado de vulnerabilidades do GitHub](https://github.com/SandroSena/dashboard-automatizado/security/advisories/new)
(aba **Security → Report a vulnerability**). Só o mantenedor vê o relato.

Inclua, se puder: o que encontrou, como reproduzir (passos, requisição, versão/commit) e o impacto
que você imagina. Respondo assim que possível; o projeto é pessoal, sem SLA formal.

Ao testar, use o ambiente local (`pnpm dev`, com os dados fictícios do seed). Não faça testes
automatizados, de carga ou de força bruta contra a produção, e nunca tente acessar dados de
outras pessoas.

## Versões suportadas

Só a `main` (o que está em produção) recebe correções.

## Modelo de segurança (resumo)

O app guarda dados financeiros de pessoas e de casais. A regra central é: **uma transação pessoal
só é visível ao dono**; o único dado compartilhado são as despesas do casal, e só com os membros
ativos.

- **Escopo vem da sessão.** O `AccessScope` é derivado do usuário autenticado; a API nunca confia
  em `owner_id`/`household_id` vindos do cliente. Casal fora do escopo responde 404.
- **Row Level Security forçado no Postgres** como segunda camada (ADR 0006 e 0019): todas as
  tabelas financeiras têm RLS com `FORCE`, e a API conecta com um papel **sem `SUPERUSER` nem
  `BYPASSRLS`**. As migrações rodam com outro papel, dono do schema, que nunca é configurado na
  Vercel. `pnpm db:verify:prod` prova isso contra a produção.
- **CSRF por `Origin`.** Toda mutação com cookie de sessão exige o cabeçalho `Origin` da própria
  origem; o cookie é ignorado quando a requisição traz `Authorization: Bearer`.
- **Rate limit** guardado no banco: login (5 tentativas a cada 15 min por IP + e-mail), cadastro,
  endpoints OAuth e tentativas com token inválido.
- **Senhas com argon2id** e lista de senhas comuns recusadas no cadastro.
- **Tokens só com hash.** Tokens pessoais (`fin_pat_…`, com escopo `read` ou `write`) e tokens
  OAuth (`fin_oat_…`) são guardados apenas como hash; o valor aparece uma única vez ao criar.
- **OAuth 2.1 com PKCE (S256)** para o conector do Claude: tokens opacos de 15 minutos, refresh
  rotativo de 30 dias, registro dinâmico restrito ao callback do Claude e a loopback.
- **CSP com hash** (sem `unsafe-inline` para scripts) e cabeçalhos de segurança no `vercel.json`.
- **Cadastro fechado** por allowlist de e-mails (`SIGNUP_ALLOWLIST`) mais convite do casal.
- **Segredos fora do repositório.** Nenhum `.env` é versionado; o CI roda com Postgres efêmero e
  credenciais só de teste. O histórico foi auditado antes de o repositório ficar público.

Detalhes nas decisões de arquitetura ([`docs/adr/`](docs/adr/README.md)) e na seção de segurança
da documentação técnica.
