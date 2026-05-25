-- =============================================================================
-- ELUNA — RESET tablas (catálogo + pedidos)
-- =============================================================================
-- Borra: categorías, productos, variantes, imágenes, proveedores, pedidos.
-- CONSERVA:
--   • Usuarios en Authentication (auth.users)
--   • Tabla profiles y flag is_admin (tu usuario admin sigue igual)
--   • Bucket product-images y sus políticas de Storage
--
-- Después ejecuta: schema.sql → (opcional seed.sql)
-- NO hace falta storage.sql ni make-admin.sql si ya los tenías.
-- =============================================================================

-- Triggers de tablas que se eliminan
drop trigger if exists sync_stock_on_variant on public.product_variants;
drop trigger if exists products_updated_at on public.products;
drop trigger if exists orders_updated_at on public.orders;

-- Funciones de pedidos y stock (no tocar is_admin ni handle_new_user)
drop function if exists public.get_order_items_for_customer(uuid, text);
drop function if exists public.get_order_for_customer(uuid, text);
drop function if exists public.sync_product_stock_from_variants() cascade;

-- Tablas de negocio (orden por dependencias)
drop table if exists public.order_items cascade;
drop table if exists public.orders cascade;
drop table if exists public.product_variants cascade;
drop table if exists public.product_images cascade;
drop table if exists public.products cascade;
drop table if exists public.categories cascade;
drop table if exists public.suppliers cascade;

-- Tipos enum de catálogo/pedidos
drop type if exists public.dispatch_mode cascade;
drop type if exists public.size_scheme cascade;
drop type if exists public.order_status cascade;
