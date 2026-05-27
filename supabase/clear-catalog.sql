-- =============================================================================
-- ELUNA — Vaciar catálogo (productos, categorías, proveedores)
-- =============================================================================
-- Para que tu compañero cargue todo desde cero en el admin.
-- CONSERVA: usuarios admin, pedidos (ejecuta clear-orders.sql aparte si quieres),
--           bucket product-images (las imágenes viejas pueden quedar huérfanas).
--
-- Si quieres catálogo + pedidos vacíos: clear-orders.sql y luego este archivo.
-- =============================================================================

delete from public.order_items;
delete from public.orders;

delete from public.product_variants;
delete from public.product_images;
delete from public.products;
delete from public.categories;
delete from public.suppliers;

-- Opcional: imágenes huérfanas en Storage → borrar manualmente en
-- Dashboard → Storage → product-images

select
  (select count(*) from public.categories) as categorias,
  (select count(*) from public.products) as productos,
  (select count(*) from public.orders) as pedidos;
