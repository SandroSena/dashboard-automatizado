# 0023 — Limpeza diária de dados vencidos (Vercel Schedules + `app.cleanup_expired()`)

**Status:** Proposto · 2026-11-25

## Contexto

Sessões, tokens OAuth (acesso 15 min, refresh rotativo 30 dias), verificações (pedidos OAuth
pendentes, códigos), asserções `jti`, linhas de rate limit e clientes OAuth do registro dinâmico
(DCR — o Claude registra um por conexão) só crescem: nada os apaga depois de vencer. Não são
dados financeiros, mas são dados de autenticação que não precisam existir depois de vencidos
(minimização) e pesam nas tabelas consultadas a cada requisição.

A API roda como Vercel Function (ADR 0020) e o papel dela não tem BYPASSRLS nem DELETE amplo
fora do que o app usa. Precisávamos de um agendamento sem rota pública nova.

## Decisão

1. **Função no banco** `app.cleanup_expired()` (migração `0011_cleanup_expired`), no padrão de
   `app.leave_household()` (ADR 0019): `SECURITY DEFINER`, `SET search_path = pg_catalog, public`,
   dono = migrador, `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE` só para `financas_app`. Sem
   parâmetros, devolve só contagens (`jsonb`). Lock consultivo de transação evita duas execuções
   simultâneas. Índice novo `verifications_expires_at_idx` (as outras colunas já tinham índice).
2. **O que apaga** (e só isso):
   - `sessions` com `expires_at < now() − 1 h` (a folga é maior que a vida do access token OAuth,
     então apagar a sessão — o que zera `session_id` nos tokens — nunca reabilita um token);
   - `oauth_access_tokens` vencidos, **exceto o mais recente de cada (usuário, cliente)**: ele é o
     "último uso" mostrado em Configurações → Conexões do Claude;
   - `oauth_refresh_tokens` vencidos, fora da janela de replay da rotação
     (`rotation_replay_expires_at`) e sem access token retido apontando para eles;
   - `oauth_client_assertions` e `verifications` com `expires_at < now()`;
   - `rate_limits` com `last_request` (epoch **ms**) há mais de 1 dia (a maior janela é 1 h);
   - `oauth_clients` **só de DCR** (`client_discovery_id is null`, sem `user_id`/`reference_id`),
     criados há mais de 30 dias, **sem nenhum consentimento** e sem token de acesso/refresh não
     vencido. FKs `on delete cascade` levam `oauth_client_resources` e tokens retidos vencidos.
3. **O que fica de fora, de propósito**:
   - **Refresh tokens revogados ainda não vencidos**: o plugin, ao receber um refresh revogado
     reapresentado, invalida a família inteira (detecção de roubo). Apagar antes do vencimento
     trocaria isso por um simples "não encontrado". Eles somem sozinhos em até 30 dias.
   - **Clientes CIMD** (`client_discovery_id = 'cimd'`): um por URL de metadados do Claude, são
     revalidados pelo documento e reaproveitados por todas as conexões. Clientes "managed" não
     existem (`clientPrivileges: () => false`); mesmo assim, cliente com dono nunca é apagado.
   - **Clientes com consentimento**: o consentimento é a "conexão" visível ao usuário; quem remove
     é ele (Configurações) ou a exclusão de conta.
   - **Tokens pessoais (PATs)** vencidos/revogados: aparecem para o dono como histórico na tela de
     tokens, são poucos (criados à mão) e a tabela tem RLS forçado (o dono do schema também passa
     pelo RLS — apagar exigiria desligar o FORCE dentro da função). Sem ganho que justifique.
   - **Convites** (`household_invites`) vencidos: histórico do casal, com RLS; fora do escopo.
   - Transações, categorias, orçamentos, acertos, layouts, usuários e casais: nunca.
4. **Aplicação**: caso de uso `CleanupExpiredData` (porta `ExpiredDataPurger`, implementação
   `PgExpiredDataPurger` que faz `select app.cleanup_expired()` e valida o `jsonb`). Exceção
   consciente à regra "todo caso de uso recebe `AccessScope`": é tarefa de sistema, sem usuário e
   sem entrada do cliente. Log de uma linha JSON só com contagens, total e duração.
5. **Agendamento**: Vercel Schedules (beta) com alvo `function` **privado** — `api/cleanup.mjs`
   (reexporta `apps/api/dist/vercel/cleanup.mjs`, segundo bundle do mesmo `pnpm vercel-build`) com
   `experimentalTriggers: [{ "type": "schedule/v1beta" }]` e
   `schedules.cleanup-expired = { schedule: "0 6 * * *", timezone: "America/Sao_Paulo", function: "api/cleanup" }`.
   O handler usa `handleSchedule` do `@vercel/schedules` (0.0.3, versão exata) e exporta só `POST`.
   Só o agendador invoca a função: sem `path` público, sem `crons`, sem `CRON_SECRET`, sem
   rewrite. Defesa em profundidade: o `handleSchedule` recusa (400) o que não for disparo válido,
   e mesmo um disparo forjado só apagaria o que já venceu (idempotente). Usa só `DATABASE_URL`.
6. **Manual**: `pnpm db:cleanup` roda o mesmo caso de uso no banco do `.env`.

## Alternativas consideradas

- **Vercel Cron Jobs (`crons` + rota `path` + `CRON_SECRET`)**: exigiria rota pública protegida
  por segredo compartilhado. Descartado em favor do alvo `function` privado.
- **`pg_cron` no Neon**: tira o agendamento do repositório e depende de extensão/plano; logs e
  falhas ficariam fora da Vercel.
- **Limpeza oportunista nas requisições** (como o `savePending` já faz com pedidos OAuth): custo
  na latência e cobertura irregular.
- **DELETE direto pelo papel da API**: exigiria `DELETE` amplo em tabelas de auth para a API;
  a função `SECURITY DEFINER` restringe o poder a "apagar o vencido".

## Consequências

- Deploy depende do Schedules habilitado na conta (beta): se não estiver, o deploy falha — remover
  o bloco `schedules` e o gatilho reverte. No Preview o agendamento fica inativo por padrão.
- A `0011` precisa estar aplicada (`pnpm db:migrate:prod`) **antes** do deploy que liga o
  agendamento; sem ela a execução falha (500) e aparece no painel, sem efeito colateral.
- Testes: unitários (caso de uso, validação das contagens, handler e bundle) e integração com
  Postgres real (`test/integration/cleanup.test.ts`: só o vencido some, válidos/outros usuários e
  dados financeiros ficam, permissões da função, migração down/up).
