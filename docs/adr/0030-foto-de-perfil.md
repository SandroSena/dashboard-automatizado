# 0030 — Foto de perfil guardada no Postgres

**Status:** Aceito · 2026-12-01 (decisões do usuário; complementa 0006, 0014 e 0019)

## Contexto

O círculo com a inicial do nome (`Avatar`) aparece no menu da conta (cabeçalho), no topo da tela do
casal e na lista de membros. O usuário quer poder trocar a inicial por uma foto. Decisões dele:

- **Quem vê:** o próprio usuário e quem é membro **ativo** do mesmo casal. Mais ninguém.
- **Onde fica:** no nosso Postgres, sem serviço de arquivos novo (Vercel Blob foi descartado).
- **Onde trocar:** em Preferências ("Adicionar foto"/"Trocar foto" e "Remover") e, depois do
  primeiro teste no preview, também direto no menu da conta (clicar no nome), sem tela de recorte.
- Sem opções visuais em PDF: o círculo continua o mesmo; o designer revisa a tela pronta.

## Decisão

1. **Tabela `user_avatars`** (migração `0015_user_avatars`): `user_id` PK/FK (no máximo uma foto por
   pessoa), `content bytea`, `mime_type`, `updated_at`. CHECKs: tipo em JPEG/PNG/WebP e tamanho de
   1 byte a 100 KB. Não é tabela financeira (pertence ao usuário, como `personal_access_tokens`).
   Separada de `users` para que as consultas do dia a dia não carreguem os bytes; `users.image` do
   Better Auth não é usada.
2. **RLS enable + force.** Leitura: `user_id = app.current_user_id()` ou `user_id` em
   `app.active_co_member_ids()` (função nova, SECURITY DEFINER, membros ativos dos casais ativos de
   quem está na sessão). Escrita: só o próprio. Entra em `FORCED_RLS_TABLES` (`db:verify`). O
   repositório também filtra pelo `AccessScope` (duas camadas).
3. **Rotas:** `PUT /api/me/avatar` (JSON `{ image: <base64> }`, só sessão), `DELETE /api/me/avatar`
   (só sessão, 204 idempotente) e `GET /api/users/:id/avatar?v=` (sessão ou bearer, inclusive
   `read`). O tipo é decidido **pelos magic bytes**, nunca pelo cliente; SVG e qualquer outro tipo →
   422 (SVG pode carregar script). Não visível e inexistente respondem o mesmo 404. A resposta da
   imagem vai com `nosniff`, `Content-Disposition: inline`, `CSP: default-src 'none'; sandbox` e
   cache `private, immutable` quando o `?v=` bate com a versão atual.
4. **Contrato:** `avatarUrl: string | null` no `GET /api/me` e em `HouseholdMemberDto`
   (`/api/users/<id>/avatar?v=<epoch ms>`; a versão muda a cada troca e quebra o cache). Ex-membro
   sempre `null`.
5. **Front:** o navegador corta quadrado no centro, reduz para 512×512 e codifica WebP (ou JPEG),
   ficando em dezenas de KB.
   A redução usa reamostragem de alta qualidade (`createImageBitmap` com `resizeQuality: 'high'`
   ou passos de metade no canvas): a primeira versão, em 256×256 e redução de uma vez, ficou
   borrada ao lado do nome em telas de alta densidade. Sem foto ou com erro de carregamento, o `Avatar` mostra a inicial na
   cor do membro, como antes.
6. **Excluir conta** apaga a foto explicitamente em `deletePersonalDataAndAnonymize` (o usuário é
   anonimizado, não removido). **Sair do casal** corta a visibilidade nos dois sentidos pelo RLS.
7. **Sem MCP:** nenhuma tool nova; trocar ou remover foto é só pela tela, com sessão.

## Consequências

- Nada novo para configurar no deploy; a foto entra nos backups do banco.
- Custo de banco desprezível (uma linha de ~30 KB por pessoa).
- Ajustar o recorte e mostrar a foto pelo Claude ficaram fora desta versão.
- Down da migração = `DROP TABLE` + `DROP FUNCTION` (perde as fotos; nada financeiro é tocado).
