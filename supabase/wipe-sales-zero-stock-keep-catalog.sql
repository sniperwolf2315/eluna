-- =============================================================================
-- ELUNA — Borrar ventas, conservar usuarios/proveedores/catálogo, stock = 0
-- =============================================================================
-- CONSERVA:
--   • auth.users + profiles (admin y vendedor)
--   • suppliers, categories, catalog_colors
--   • products, product_images, product_variants (mismas fotos, tallas y colores)
--   • vendor_accounts (ficha del vendedor; saldo → 0)
--
-- BORRA:
--   • Pedidos online, ventas físicas, apartados de vendedores, entregas
--   • Cartera de clientes y movimientos de cartera de vendedores
--   • Movimientos de inventario y stock asignado a vendedores
--
-- NO borra gastos ni configuración ERP (empresa, caja, bodegas).
--
--   npx supabase db query --linked --file supabase/wipe-sales-zero-stock-keep-catalog.sql
-- =============================================================================

create schema if not exists backup_pre_sales_wipe_20260822;

do $$
begin
  if exists (
    select 1
    from information_schema.tables
    where table_schema = 'backup_pre_sales_wipe_20260822'
      and table_name = '_snapshot_meta'
  ) then
    raise exception
      'El snapshot backup_pre_sales_wipe_20260822 ya existe. No se vuelve a copiar.';
  end if;
end $$;

create table backup_pre_sales_wipe_20260822._snapshot_meta (
  created_at timestamptz not null default now(),
  note text not null
);

insert into backup_pre_sales_wipe_20260822._snapshot_meta (note)
values (
  'Antes de borrar ventas y poner stock en 0. Conserva usuarios, proveedores y catálogo.'
);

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
    'vendor_ledger',
    'vendor_stock',
    'inventory_movements'
  ];
begin
  foreach t in array tables loop
    if to_regclass('public.' || t) is not null then
      execute format(
        'create table backup_pre_sales_wipe_20260822.%I as table public.%I',
        t, t
      );
    end if;
  end loop;
end $$;

create table backup_pre_sales_wipe_20260822.product_stock as
select id, stock from public.products;

create table backup_pre_sales_wipe_20260822.product_variant_stock as
select id, product_id, stock from public.product_variants;

create table backup_pre_sales_wipe_20260822.vendor_accounts as
select * from public.vendor_accounts;

begin;

do $$
declare
  v_users_before integer;
  v_profiles_before integer;
  v_suppliers_before integer;
  v_products_before integer;
  v_images_before integer;
  v_variants_before integer;
  v_users_after integer;
  v_profiles_after integer;
  v_suppliers_after integer;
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
    'order_items',
    'orders'
  ];
begin
  select count(*) into v_users_before from auth.users;
  select count(*) into v_profiles_before from public.profiles;
  select count(*) into v_suppliers_before from public.suppliers;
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
        updated_at = now();
  end if;

  update public.product_variants set stock = 0;
  update public.products set stock = 0;

  select count(*) into v_users_after from auth.users;
  select count(*) into v_profiles_after from public.profiles;
  select count(*) into v_suppliers_after from public.suppliers;
  select count(*) into v_products_after from public.products;
  select count(*) into v_images_after from public.product_images;
  select count(*) into v_variants_after from public.product_variants;

  if v_users_after <> v_users_before or v_profiles_after <> v_profiles_before then
    raise exception
      'ABORT: usuarios deben conservarse (auth %→%, profiles %→%).',
      v_users_before, v_users_after, v_profiles_before, v_profiles_after;
  end if;

  if v_suppliers_after <> v_suppliers_before then
    raise exception
      'ABORT: proveedores deben conservarse (%→%).',
      v_suppliers_before, v_suppliers_after;
  end if;

  if v_products_after <> v_products_before
     or v_images_after <> v_images_before
     or v_variants_after <> v_variants_before then
    raise exception
      'ABORT: catálogo debe conservarse (productos %→%, fotos %→%, variantes %→%).',
      v_products_before, v_products_after, v_images_before, v_images_after,
      v_variants_before, v_variants_after;
  end if;
end $$;

commit;

select 'orders' as tabla, count(*)::text as registros from public.orders
union all select 'vendor_sales', count(*)::text from public.vendor_sales
union all select 'retail_sales', count(*)::text from public.retail_sales
union all select 'vendor_stock', count(*)::text from public.vendor_stock
union all select 'suppliers', count(*)::text from public.suppliers
union all select 'auth_users', count(*)::text from auth.users
union all select 'products', count(*)::text from public.products
union all select 'product_images', count(*)::text from public.product_images
union all select 'products_stock_sum', coalesce(sum(stock), 0)::text from public.products
union all select 'variant_stock_sum', coalesce(sum(stock), 0)::text from public.product_variants;
