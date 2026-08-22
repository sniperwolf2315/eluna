-- =============================================================================
-- ELUNA — Reset de inventario y contabilidad (conserva usuarios y catálogo)
-- =============================================================================
-- CONSERVA (obligatorio para poder validar):
--   • auth.users (correo, contraseña, sesión)
--   • public.profiles (is_admin, is_vendor, nombre, teléfono)
--   • Cuentas de vendedor (vendor_accounts): se deja la ficha; solo se pone saldo en 0
--   • Catálogo completo: products, product_images, product_variants (talla/color)
--   • URLs de fotos y bucket Storage product-images
--   • catalog_colors, size_scheme, categories, suppliers
--
-- NUNCA: delete de auth.users, profiles, products, product_images ni product_variants.
--         Solo se pone stock = 0 en productos y variantes.
--
-- BORRA / PONE EN CERO:
--   • Pedidos online, ventas físicas, apartados, entregas
--   • Stock de tienda y de vendedores (cantidades → 0)
--   • Cartera de vendedores y clientes, gastos, cierres, movimientos
--
-- ROLLBACK DE DATOS:
--   1. Crea el esquema backup_pre_erp_20260822 (solo la primera vez).
--   2. Para restaurar: supabase/restore-pre-erp-snapshot.sql
--
-- Entorno: ejecutar primero en DEV. En PROD, solo después de confirmar.
--   npx supabase link --project-ref npqutmlvgyuqjcyhdotu
--   npx supabase db query --linked --file supabase/reset-inventory-accounting-keep-users.sql
-- =============================================================================

create schema if not exists backup_pre_erp_20260822;

do $$
begin
  if exists (
    select 1
    from information_schema.tables
    where table_schema = 'backup_pre_erp_20260822'
      and table_name = '_snapshot_meta'
  ) then
    raise exception
      'El snapshot backup_pre_erp_20260822 ya existe. No se vuelve a copiar para no perder el punto de rollback. Ejecuta wipe sobre datos actuales o restaura con restore-pre-erp-snapshot.sql.';
  end if;
end $$;

create table backup_pre_erp_20260822._snapshot_meta (
  created_at timestamptz not null default now(),
  note text not null
);

insert into backup_pre_erp_20260822._snapshot_meta (note)
values (
  'Snapshot antes de vaciar inventario y contabilidad. Conserva usuarios, productos, imágenes, colores y tallas. Restaurar con restore-pre-erp-snapshot.sql'
);

-- Copias (solo si la tabla existe)
do $$
declare
  t text;
  tables text[] := array[
    'orders',
    'order_items',
    'vendor_sales',
    'vendor_sale_items',
    'vendor_physical_deliveries',
    'retail_sales',
    'retail_sale_items',
    'store_customers',
    'customer_accounts',
    'customer_ledger',
    'vendor_accounts',
    'vendor_stock',
    'vendor_ledger',
    'inventory_movements',
    'business_expenses',
    'accounting_period_closures'
  ];
begin
  foreach t in array tables loop
    if to_regclass('public.' || t) is not null then
      execute format(
        'create table backup_pre_erp_20260822.%I as table public.%I',
        t, t
      );
    end if;
  end loop;
end $$;

create table backup_pre_erp_20260822.product_stock as
select id, stock from public.products;

create table backup_pre_erp_20260822.product_variant_stock as
select id, product_id, stock from public.product_variants;

-- Evidencia (no se restauran porque no se borran)
create table backup_pre_erp_20260822.profiles as table public.profiles;
create table backup_pre_erp_20260822.auth_users as
select id, email, created_at, last_sign_in_at
from auth.users;
create table backup_pre_erp_20260822.products_kept as
select id, name, slug, is_active from public.products;
create table backup_pre_erp_20260822.product_images_kept as
select id, product_id, url, is_primary, sort_order from public.product_images;

begin;

do $$
declare
  v_users_before integer;
  v_profiles_before integer;
  v_users_after integer;
  v_profiles_after integer;
  v_products_before integer;
  v_images_before integer;
  v_variants_before integer;
  v_products_after integer;
  v_images_after integer;
  v_variants_after integer;
  t text;
  tables text[] := array[
    'vendor_physical_deliveries',
    'vendor_sale_items',
    'vendor_sales',
    'retail_sale_items',
    'retail_sales',
    'customer_ledger',
    'customer_accounts',
    'store_customers',
    'vendor_ledger',
    'vendor_stock',
    'inventory_movements',
    'business_expenses',
    'accounting_period_closures',
    'order_items',
    'orders'
  ];
begin
  select count(*) into v_users_before from auth.users;
  select count(*) into v_profiles_before from public.profiles;
  select count(*) into v_products_before from public.products;
  select count(*) into v_images_before from public.product_images;
  select count(*) into v_variants_before from public.product_variants;

  foreach t in array tables loop
    if to_regclass('public.' || t) is not null then
      execute format('delete from public.%I', t);
    end if;
  end loop;

  if to_regclass('public.vendor_accounts') is not null then
    update public.vendor_accounts
    set balance_owed = 0,
        notes = null,
        updated_at = now();
  end if;

  update public.product_variants set stock = 0;
  update public.products set stock = 0;

  select count(*) into v_users_after from auth.users;
  select count(*) into v_profiles_after from public.profiles;
  select count(*) into v_products_after from public.products;
  select count(*) into v_images_after from public.product_images;
  select count(*) into v_variants_after from public.product_variants;

  if v_users_after <> v_users_before or v_profiles_after <> v_profiles_before then
    raise exception
      'ABORT: los usuarios registrados deben conservarse (auth %→%, profiles %→%). No se aplica el reset.',
      v_users_before, v_users_after, v_profiles_before, v_profiles_after;
  end if;

  if v_products_after <> v_products_before
     or v_images_after <> v_images_before
     or v_variants_after <> v_variants_before then
    raise exception
      'ABORT: productos e imágenes deben conservarse (productos %→%, fotos %→%, variantes %→%). No se aplica el reset.',
      v_products_before, v_products_after, v_images_before, v_images_after,
      v_variants_before, v_variants_after;
  end if;
end $$;

commit;

select 'snapshot' as paso, created_at, note
from backup_pre_erp_20260822._snapshot_meta;

select 'orders' as tabla, count(*)::text as registros from public.orders
union all select 'vendor_sales', count(*)::text from public.vendor_sales
union all select 'retail_sales', count(*)::text from public.retail_sales
union all select 'vendor_stock', count(*)::text from public.vendor_stock
union all select 'inventory_movements', count(*)::text from public.inventory_movements
union all select 'business_expenses', count(*)::text from public.business_expenses
union all select 'accounting_period_closures', count(*)::text from public.accounting_period_closures
union all select 'store_customers', count(*)::text from public.store_customers
union all select 'auth_users', count(*)::text from auth.users
union all select 'profiles', count(*)::text from public.profiles
union all select 'profiles_admin', count(*)::text from public.profiles where is_admin
union all select 'profiles_vendor', count(*)::text from public.profiles where is_vendor
union all select 'catalog_colors', count(*)::text from public.catalog_colors
union all select 'products', count(*)::text from public.products
union all select 'product_images', count(*)::text from public.product_images
union all select 'product_variants', count(*)::text from public.product_variants
union all select 'products_stock_sum', coalesce(sum(stock), 0)::text from public.products
union all select 'variant_stock_sum', coalesce(sum(stock), 0)::text from public.product_variants;

-- Usuarios que siguen pudiendo entrar a validar (mismas claves)
select
  u.email,
  p.full_name,
  p.is_admin,
  p.is_vendor,
  p.created_at
from public.profiles p
join auth.users u on u.id = p.id
order by p.is_admin desc, p.is_vendor desc, u.email;
