-- down de 0010_category_colors_custom.
--
-- Volta à paleta de 8 cores sem cor livre (estado da 0009). Perda de dados documentada:
-- * categorias com `custom_color` ficam "Sem cor" (`color_index` já é null nelas, pela
--   exclusividade) e a coluna some;
-- * qualquer `color_index` > 8 vira null — inclui o preenchimento da 0010 (Pets 10, Compras 11,
--   Viagem 12, Educação 14, Presentes 16 voltam a neutras, como na 0009) e as cores 9..16
--   escolhidas pelo usuário. Cores 1..8 ficam intactas.
ALTER TABLE public.categories NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
UPDATE public.categories SET color_index = NULL WHERE color_index > 8;--> statement-breakpoint
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "categories" DROP CONSTRAINT "categories_color_exclusive_chk";--> statement-breakpoint
ALTER TABLE "categories" DROP CONSTRAINT "categories_custom_color_chk";--> statement-breakpoint
ALTER TABLE "categories" DROP COLUMN "custom_color";--> statement-breakpoint
ALTER TABLE "categories" DROP CONSTRAINT "categories_color_index_chk";--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_color_index_chk" CHECK (color_index is null or color_index between 1 and 8);
