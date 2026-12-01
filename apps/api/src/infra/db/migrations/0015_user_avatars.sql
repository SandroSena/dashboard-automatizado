-- 0015_user_avatars — foto de perfil guardada no próprio Postgres (sem serviço de arquivos).
--
-- * `user_avatars`: no máximo UMA por usuário (PK user_id). Bytes em `bytea` (até 100 KB) e o
--   tipo detectado pela API pelos magic bytes (JPEG/PNG/WebP — o tipo do cliente é ignorado);
--   os CHECKs repetem tipo e tamanho como defesa em profundidade. Não usa `users.image`.
-- * Não é tabela financeira (não tem owner/household): pertence ao usuário (`user_id`).
-- * RLS enable + FORCE. Leitura: o próprio usuário OU quem é membro ATIVO de um casal ativo em
--   comum (`app.active_co_member_ids()`, SECURITY DEFINER como `app.user_household_ids()` para
--   ler household_members sem recursão de RLS). Ex-membro (quem saiu) não vê a foto de quem
--   ficou nem é visto. Escrita (INSERT/UPDATE/DELETE): só o próprio.
-- * Índice: a PK atende as buscas (por usuário; join da lista de membros pelo user_id). A lista
--   de membros/GET /me lê só `updated_at` (versão da URL), nunca o `content`.
-- * Excluir conta apaga a linha explicitamente (o usuário é anonimizado, não apagado; a FK
--   ON DELETE CASCADE cobre só a remoção real do usuário).
CREATE TABLE "user_avatars" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"content" bytea NOT NULL,
	"mime_type" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_avatars_mime_type_chk" CHECK (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
	CONSTRAINT "user_avatars_size_chk" CHECK (octet_length(content) between 1 and 102400)
);
--> statement-breakpoint
ALTER TABLE "user_avatars" ADD CONSTRAINT "user_avatars_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Membros ativos dos casais ativos do usuário da transação (inclui ele mesmo).
CREATE FUNCTION app.active_co_member_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, public
  AS $$
    SELECT m.user_id
    FROM public.household_members m
    WHERE m.left_at IS NULL
      AND m.household_id IN (SELECT app.user_household_ids())
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.active_co_member_ids() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.active_co_member_ids() TO financas_app;
--> statement-breakpoint
ALTER TABLE public.user_avatars ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.user_avatars FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY user_avatars_select_pol ON public.user_avatars FOR SELECT
  USING (user_id = app.current_user_id() OR user_id IN (SELECT app.active_co_member_ids()));
--> statement-breakpoint
CREATE POLICY user_avatars_insert_pol ON public.user_avatars FOR INSERT
  WITH CHECK (user_id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY user_avatars_update_pol ON public.user_avatars FOR UPDATE
  USING (user_id = app.current_user_id())
  WITH CHECK (user_id = app.current_user_id());
--> statement-breakpoint
CREATE POLICY user_avatars_delete_pol ON public.user_avatars FOR DELETE
  USING (user_id = app.current_user_id());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_avatars TO financas_app;
