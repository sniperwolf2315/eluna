-- =============================================================================
-- ELUNA — Restaurar inventario/contabilidad desde backup_pre_erp_20260822
-- =============================================================================
-- Revierte supabase/reset-inventory-accounting-keep-users.sql
-- No toca auth.users ni public.profiles (los mismos usuarios siguen validando).
-- No borra products ni product_images: solo restaura cantidades de stock.
-- No toca colores ni definición de tallas.
--
--   npx supabase db query --linked --file supabase/restore-pre-erp-snapshot.sql
-- =============================================================================

do $$
begin
  if to_regclass('backup_pre_erp_20260822._snapshot_meta') is null then
    raise exception 'No existe backup_pre_erp_20260822. No hay punto de rollback de datos.';
  end if;
end $$;

begin;

delete from public.vendor_physical_deliveries where true;
delete from public.vendor_sale_items where true;
delete from public.vendor_sales where true;
delete from public.retail_sale_items where true;
delete from public.retail_sales where true;
delete from public.customer_ledger where true;
delete from public.customer_accounts where true;
delete from public.store_customers where true;
delete from public.vendor_ledger where true;
delete from public.vendor_stock where true;
delete from public.inventory_movements where true;
delete from public.business_expenses where true;
delete from public.accounting_period_closures where true;
delete from public.order_items where true;
delete from public.orders where true;
delete from public.vendor_accounts where true;

do $$
declare
  src text;
  dest text;
  pairs text[][] := array[
    array['vendor_accounts', 'vendor_accounts'],
    array['store_customers', 'store_customers'],
    array['customer_accounts', 'customer_accounts'],
    array['customer_ledger', 'customer_ledger'],
    array['vendor_stock', 'vendor_stock'],
    array['vendor_ledger', 'vendor_ledger'],
    array['orders', 'orders'],
    array['order_items', 'order_items'],
    array['retail_sales', 'retail_sales'],
    array['retail_sale_items', 'retail_sale_items'],
    array['vendor_sales', 'vendor_sales'],
    array['vendor_sale_items', 'vendor_sale_items'],
    array['vendor_physical_deliveries', 'vendor_physical_deliveries'],
    array['inventory_movements', 'inventory_movements'],
    array['business_expenses', 'business_expenses'],
    array['accounting_period_closures', 'accounting_period_closures']
  ];
  i int;
begin
  for i in 1 .. array_length(pairs, 1) loop
    src := 'backup_pre_erp_20260822.' || pairs[i][1];
    dest := 'public.' || pairs[i][2];
    if to_regclass(src) is not null and to_regclass(dest) is not null then
      execute format('insert into %s select * from %s', dest, src);
    end if;
  end loop;
end $$;

update public.product_variants pv
set stock = s.stock
from backup_pre_erp_20260822.product_variant_stock s
where pv.id = s.id;

update public.products p
set stock = s.stock
from backup_pre_erp_20260822.product_stock s
where p.id = s.id;

commit;

select created_at, note
from backup_pre_erp_20260822._snapshot_meta;

select 'orders' as tabla, count(*)::text as registros from public.orders
union all select 'vendor_stock', count(*)::text from public.vendor_stock
union all select 'inventory_movements', count(*)::text from public.inventory_movements
union all select 'business_expenses', count(*)::text from public.business_expenses;
