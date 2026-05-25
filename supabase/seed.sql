-- =============================================================================
-- ELUNA — Datos de prueba (opcional)
-- Ejecutar después de schema.sql. Omitir en producción si no quieres demo.
-- =============================================================================

insert into public.categories (name, slug, description) values
  ('General', 'general', 'Productos destacados'),
  ('Novedades', 'novedades', 'Lo más reciente')
on conflict (slug) do nothing;

insert into public.products (category_id, name, slug, description, price, stock, is_active, origin_city)
select c.id, 'Producto demo', 'producto-demo',
  'Descripción de ejemplo para tu primera publicación en Eluna.',
  49900, 10, true, 'Facatativá'
from public.categories c
where c.slug = 'general'
  and not exists (select 1 from public.products where slug = 'producto-demo')
limit 1;
