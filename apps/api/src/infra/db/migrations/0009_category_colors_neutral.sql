-- 0009_category_colors_neutral — cores das categorias, Fase 5 (opção 3 aprovada).
--
-- * `color_index` passa a aceitar null = "Sem cor" (neutra); quando preenchida continua 1..8.
-- * Só as 8 despesas principais têm cor (uma por índice, sem repetir). "Outros" e as demais
--   ficam neutras; a cor de "Outros" (8) vai para "Contas da casa". Nas receitas, só
--   "Outras receitas" (8) fica neutra, como "Outros"; as demais receitas não mudam.
-- * Migração de DADOS nas categorias padrão (system_key) já existentes, pessoais e do casal:
--   muda **só onde a cor ainda é a original do padrão**. Quem trocou a cor fica intacto.
-- * O dono do schema também está sujeito ao RLS (FORCE em 0001): o UPDATE roda com o FORCE
--   desligado só dentro desta transação e religado em seguida.
ALTER TABLE "categories" DROP CONSTRAINT "categories_color_index_chk";--> statement-breakpoint
ALTER TABLE "categories" ALTER COLUMN "color_index" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_color_index_chk" CHECK (color_index is null or color_index between 1 and 8);--> statement-breakpoint
ALTER TABLE public.categories NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
UPDATE public.categories AS c
   SET color_index = m.new_color
  FROM (VALUES
    ('other',        'expense', 8::smallint, NULL::smallint),
    ('utilities',    'expense', 1::smallint, 8::smallint),
    ('education',    'expense', 2::smallint, NULL::smallint),
    ('shopping',     'expense', 3::smallint, NULL::smallint),
    ('pets',         'expense', 4::smallint, NULL::smallint),
    ('travel',       'expense', 5::smallint, NULL::smallint),
    ('gifts',        'expense', 6::smallint, NULL::smallint),
    ('other_income', 'income',  8::smallint, NULL::smallint)
  ) AS m(system_key, kind, old_color, new_color)
 WHERE c.system_key = m.system_key
   AND c.kind = m.kind
   AND c.color_index = m.old_color;--> statement-breakpoint
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;
