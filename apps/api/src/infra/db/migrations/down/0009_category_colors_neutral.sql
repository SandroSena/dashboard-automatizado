-- down de 0009_category_colors_neutral.
--
-- Restaura as cores originais das categorias padrão onde estão no valor novo do mapa (ou
-- sem cor). Como a coluna volta a ser NOT NULL, qualquer outra categoria sem cor recebe uma
-- cor: padrão → a original da system_key (inclui "Outras receitas" → 8); criada pelo
-- usuário → 8.
ALTER TABLE public.categories NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
UPDATE public.categories AS c
   SET color_index = m.old_color
  FROM (VALUES
    ('housing',        'expense', 1::smallint, 1::smallint),
    ('groceries',      'expense', 2::smallint, 2::smallint),
    ('restaurants',    'expense', 3::smallint, 3::smallint),
    ('transport',      'expense', 4::smallint, 4::smallint),
    ('health',         'expense', 5::smallint, 5::smallint),
    ('leisure',        'expense', 6::smallint, 6::smallint),
    ('subscriptions',  'expense', 7::smallint, 7::smallint),
    ('other',          'expense', 8::smallint, NULL::smallint),
    ('utilities',      'expense', 1::smallint, 8::smallint),
    ('education',      'expense', 2::smallint, NULL::smallint),
    ('shopping',       'expense', 3::smallint, NULL::smallint),
    ('pets',           'expense', 4::smallint, NULL::smallint),
    ('travel',         'expense', 5::smallint, NULL::smallint),
    ('gifts',          'expense', 6::smallint, NULL::smallint),
    ('other_income',   'income',  8::smallint, NULL::smallint)
  ) AS m(system_key, kind, old_color, new_color)
 WHERE c.system_key = m.system_key
   AND c.kind = m.kind
   AND (c.color_index IS NOT DISTINCT FROM m.new_color OR c.color_index IS NULL);--> statement-breakpoint
UPDATE public.categories SET color_index = 8 WHERE color_index IS NULL;--> statement-breakpoint
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "categories" DROP CONSTRAINT "categories_color_index_chk";--> statement-breakpoint
ALTER TABLE "categories" ALTER COLUMN "color_index" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_color_index_chk" CHECK (color_index between 1 and 8);
