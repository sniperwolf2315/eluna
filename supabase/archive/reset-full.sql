-- RESET completo (incluye profiles y políticas de Storage)
-- Solo si quieres borrar también el admin y reconfigurar todo.
-- Uso normal: ../reset.sql (conserva admin y bucket)

drop trigger if exists on_auth_user_created on auth.users;
drop trigger if exists sync_stock_on_variant on public.product_variants;
drop trigger if exists products_updated_at on public.products;
drop trigger if exists orders_updated_at on public.orders;

drop function if exists public.get_order_items_for_customer(uuid, text);
drop function if exists public.get_order_for_customer(uuid, text);
drop function if exists public.sync_product_stock_from_variants() cascade;
drop function if exists public.is_admin() cascade;
drop function if exists public.set_updated_at() cascade;
drop function if exists public.handle_new_user() cascade;

drop table if exists public.order_items cascade;
drop table if exists public.orders cascade;
drop table if exists public.product_variants cascade;
drop table if exists public.product_images cascade;
drop table if exists public.products cascade;
drop table if exists public.categories cascade;
drop table if exists public.suppliers cascade;
drop table if exists public.profiles cascade;

drop type if exists public.dispatch_mode cascade;
drop type if exists public.size_scheme cascade;
drop type if exists public.order_status cascade;

drop policy if exists "product_images_public_read" on storage.objects;
drop policy if exists "product_images_admin_upload" on storage.objects;
drop policy if exists "product_images_admin_update" on storage.objects;
drop policy if exists "product_images_admin_delete" on storage.objects;
