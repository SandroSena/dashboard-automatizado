-- down de 0015_user_avatars.
--
-- Perda de dados documentada: as fotos de perfil somem (todos voltam às iniciais); nenhum dado
-- financeiro é tocado. Políticas e RLS saem com a tabela; a função auxiliar sai em seguida.
DROP TABLE "user_avatars";
--> statement-breakpoint
DROP FUNCTION app.active_co_member_ids();
