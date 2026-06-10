-- =============================================================================
-- ELUNA — Borrar ventas y datos financieros de PRUEBA (producción)
-- =============================================================================
-- CONSERVA: usuarios, perfiles, catálogo, proveedores, Storage.
-- BORRA: pedidos online, ventas físicas, apartados vendedor, carteras, gastos,
--        cierres contables e historial de movimientos de inventario.
--
-- ⚠️  IMPORTANTE:
-- 1. Este script NO restaura automáticamente el stock de productos que se
--    descontó en ventas de prueba. Después de ejecutarlo, revisa inventario
--    en Control inventario / Productos y ajusta cantidades reales.
-- 2. Ejecuta primero en DEV para validar. En PROD: Supabase → SQL Editor → Run.
-- 3. Opcional: descomenta el filtro por fecha si solo quieres borrar registros
--    anteriores a una fecha (ver sección al final).
-- =============================================================================

-- Vista previa (opcional — comenta después de revisar)
select 'orders' as tabla, count(*)::text as registros from public.orders
union all select 'vendor_sales', count(*)::text from public.vendor_sales
union all select 'retail_sales', count(*)::text from public.retail_sales
union all select 'vendor_ledger', count(*)::text from public.vendor_ledger
union all select 'business_expenses', count(*)::text from public.business_expenses
union all select 'accounting_period_closures', count(*)::text from public.accounting_period_closures;

begin;

-- Entregas físicas pendientes de vendedores
delete from public.vendor_physical_deliveries;

-- Ventas de vendedores (apartados)
delete from public.vendor_sale_items;
delete from public.vendor_sales;

-- Ventas físicas admin
delete from public.retail_sale_items;
delete from public.retail_sales;

-- Clientes a crédito (tienda física)
delete from public.customer_ledger;
delete from public.customer_accounts;
delete from public.store_customers;

-- Cartera e inventario asignado a vendedores
delete from public.vendor_ledger;
delete from public.vendor_accounts;
delete from public.vendor_stock;

-- Historial de transferencias de inventario
delete from public.inventory_movements;

-- Gastos y cierres contables de prueba
delete from public.business_expenses;
delete from public.accounting_period_closures;

-- Pedidos online de prueba
delete from public.order_items;
delete from public.orders;

commit;

-- Confirmación
select 'orders' as tabla, count(*)::text as registros_restantes from public.orders
union all select 'vendor_sales', count(*)::text from public.vendor_sales
union all select 'retail_sales', count(*)::text from public.retail_sales
union all select 'vendor_ledger', count(*)::text from public.vendor_ledger
union all select 'business_expenses', count(*)::text from public.business_expenses;

-- =============================================================================
-- OPCIONAL: borrar solo registros anteriores a una fecha (descomenta y ajusta)
-- =============================================================================
-- define la fecha límite (no inclusive del día real si usas <):
-- \set cutoff '2026-06-01'
--
-- delete from public.vendor_physical_deliveries
--   where created_at < '2026-06-01'::timestamptz;
-- delete from public.vendor_sale_items
--   where vendor_sale_id in (
--     select id from public.vendor_sales where created_at < '2026-06-01'::timestamptz
--   );
-- delete from public.vendor_sales where created_at < '2026-06-01'::timestamptz;
-- ... (repetir patrón para cada tabla)
-- =============================================================================
