# 0019 — Sair do casal, excluir conta e tokens pessoais na API

**Status:** Proposto · 2026-11-24 (complementa 0005, 0006 e 0011)

## Contexto

Decisão de produto (CLAUDE.md, "Escopo v1"): sair do casal arquiva a participação (saldo
zerado), quem sai perde todo acesso e o histórico fica para quem ficou; excluir conta apaga
os dados pessoais e mantém um registro anonimizado. Tokens pessoais (ADR 0005) precisam
resolver o mesmo `AccessScope` nas rotas da API.

## Decisão

1. **Membros**: `household_members.left_at` (nunca apagar; sem política de DELETE) e
   `households.archived_at` (sem membros ativos). `app.user_household_ids()` considera só
   membros ativos de casais não arquivados → todo o RLS financeiro deixa de valer para quem saiu.
2. **Sair**: a regra de saldo zerado fica na aplicação (`LeaveHousehold`, 409 com
   `meta: { amountCents, direction, counterpartUserId }`); a mudança de estado é a função
   `app.leave_household()` (SECURITY DEFINER, só para o usuário da transação), porque depois de
   sair o usuário já não passaria nas políticas de UPDATE. Convites pendentes de quem sai (ou
   todos, se o casal for arquivado) são revogados; o layout dele no casal é apagado.
3. **Acerto vigente**: o saldo considera despesas/acertos com `created_at` após a saída mais
   recente (`balanceEpoch`) — ao sair o saldo estava zerado, então a conta recomeça com a nova
   pessoa. `joined_at`, `left_at` e `households.created_at` usam `now()` do banco (mesmo relógio de
   `created_at`), nunca o relógio da aplicação — com relógios diferentes a ordem de entrada (cor)
   e o acerto vigente ficariam errados.
4. **Integridade no banco**: triggers recusam ex-membro como `paid_by` de despesa nova (ou
   alterada) e como parte de acerto novo, e limitam a 2 membros ativos (AFTER INSERT, com lock
   do casal). Ex-membro não volta pelo mesmo casal (PK) — pode ser convidado para outro.
5. **Excluir conta**: exige o e-mail digitado e nenhum casal ativo (409 com `meta.households`).
   Apaga transações/orçamentos/categorias pessoais, layouts, tokens, sessões e credenciais;
   `users.email` vira `NULL` (coluna passou a aceitar nulo, CHECK `deleted_at ⇔ email null`),
   `display_name = 'Ex-membro'`, `deleted_at`. E-mails em convites são limpos por
   `app.scrub_invites_of_current_user()`. As FKs `NO ACTION` para `users` (created_by etc.)
   ficam como estão: a linha de `users` nunca é apagada.
6. **Tokens**: `Authorization: Bearer fin_pat_…` é tratado no mesmo hook de autenticação;
   cookie é ignorado nesse caminho (sem CSRF), `read` só permite métodos seguros, rotas
   `sessionOnly` recusam token. `personal_access_tokens` ganhou RLS (enable + force): dono vê os
   seus; a autenticação enxerga só o prefixo informado (`app.pat_prefix`, `withTokenScope`).
7. **Convite**: link `<origem>/convite#<token>`; prévia e aceite recebem o token no corpo (nunca
   em URL da API/logs). Quem tem o hash vê o casal e os membros só enquanto o convite está
   pendente. Cadastro com `inviteToken` aceita o convite automaticamente.

## Consequências

- A tela do casal mostra ex-membros (`former: true`, ordem/cor preservadas).
- Mudar a regra de acerto (ex.: zerar só por mês) exige revisar `balanceEpoch`.

## Adendo (2026-11-24) — um casal ativo por pessoa e reentrada

8. **Um casal ativo por pessoa**: índice único parcial `household_members_one_active_uq`
   (`user_id where left_at is null`, migração 0005) + checagem nos casos de uso (CreateHousehold,
   AcceptInvite — também no cadastro com `inviteToken`) → 409 com `code: already_in_household`
   e `meta.household { id, name }` do casal atual.
9. **Reentrada** só com convite novo e pendente: reativa a **mesma linha** de
   `household_members` (`left_at = null`, `rejoined_at = now()` do banco) via
   `app.rejoin_household()` (SECURITY DEFINER, exige `app.can_join_household`). Escolhido em vez
   de várias linhas por período porque mantém a PK e as FKs compostas (`paid_by`, acertos,
   layouts) e o `joined_at` original — a ordem/cor da pessoa não muda. O período anterior não é
   guardado em tabela própria (só a reentrada mais recente); se for preciso auditoria de
   períodos, criar `household_membership_periods` em nova migração.
10. O acerto vigente começa na mudança de participação mais recente (saída **ou** reentrada).
    Ao voltar, a pessoa vê de novo **todo** o histórico do casal, inclusive o período em que
    esteve fora (volta a ser membro; o RLS é por casal, não por período).
11. Trigger de limite de 2 ativos também na reativação (`AFTER UPDATE OF left_at`).
