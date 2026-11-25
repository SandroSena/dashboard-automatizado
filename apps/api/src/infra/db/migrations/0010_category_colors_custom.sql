-- 0010_category_colors_custom — cores das categorias, Fase 5 (opção C aprovada).
--
-- * Paleta com 16 cores: `color_index` passa a aceitar 1..16 (null continua = "Sem cor").
-- * Cor livre ("Personalizada"): coluna nova `custom_color` (`#rrggbb` minúsculo — a API
--   normaliza). Nunca as duas ao mesmo tempo (`categories_color_exclusive_chk`).
-- * Migração de DADOS nas categorias padrão de despesa (system_key) já existentes, pessoais e
--   do casal: Pets 10, Compras 11, Viagem 12, Educação 14, Presentes 16 — **só onde a cor ainda
--   é null** (quem já deu cor pela tela fica intacto). "Outros" e "Outras receitas" seguem
--   neutras. Limitação conhecida: "sem cor" escolhido de propósito nessas 5 não se distingue
--   do padrão neutro da 0009 e também recebe a cor nova.
-- * O dono do schema também está sujeito ao RLS (FORCE em 0001): o UPDATE roda com o FORCE
--   desligado só dentro desta transação e religado em seguida.
ALTER TABLE "categories" DROP CONSTRAINT "categories_color_index_chk";--> statement-breakpoint
ALTER TABLE "categories" ADD COLUMN "custom_color" text;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_custom_color_chk" CHECK (custom_color is null or custom_color ~ '^#[0-9a-f]{6}$');--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_color_exclusive_chk" CHECK (color_index is null or custom_color is null);--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_color_index_chk" CHECK (color_index is null or color_index between 1 and 16);--> statement-breakpoint
ALTER TABLE public.categories NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
UPDATE public.categories AS c
   SET color_index = m.new_color
  FROM (VALUES
    ('pets',      10::smallint),
    ('shopping',  11::smallint),
    ('travel',    12::smallint),
    ('education', 14::smallint),
    ('gifts',     16::smallint)
  ) AS m(system_key, new_color)
 WHERE c.system_key = m.system_key
   AND c.kind = 'expense'
   AND c.color_index IS NULL
   AND c.custom_color IS NULL;--> statement-breakpoint
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;
