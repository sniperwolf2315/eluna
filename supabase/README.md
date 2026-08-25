# Base de datos Eluna (Supabase)

## Archivos principales

| Archivo | Uso |
|---------|-----|
| **`reset.sql`** | Borra catálogo y pedidos. **Conserva admin y bucket.** |
| **`schema.sql`** | Crea todo el esquema desde cero. **Producción y dev.** |
| **`storage.sql`** | Políticas del bucket `product-images`. |
| **`seed.sql`** | Categorías y producto demo (opcional). |
| **`make-admin.sql`** | Marca tu usuario como administrador. |
| **`normalize-db.sql`** | Migración suave (columnas, RLS, RPC) sin borrar datos. |
| **`fix-orders-admin.sql`** | RPC listar/actualizar pedidos para admin. |
| **`diagnostico-pedidos.sql`** | Consultas rápidas de depuración. |
| **`clear-orders.sql`** | Borra solo pedidos de prueba (conserva catálogo y admin). |
| **`clear-sales-test-data.sql`** | Borra ventas online, físicas, vendedores, carteras, gastos y cierres de prueba (conserva catálogo y usuarios). **No restaura stock** descontado. |
| **`reset-inventory-accounting-keep-users.sql`** | Vacía inventario/contabilidad, stock en 0. Conserva usuarios, colores, tallas y catálogo. Crea snapshot `backup_pre_erp_20260822`. |
| **`wipe-sales-zero-stock-keep-catalog.sql`** | Borra ventas, pone stock en 0. Conserva usuarios, proveedores y catálogo. Snapshot `backup_pre_sales_wipe_20260822`. |
| **`migrations/20260822160000_erp_foundation.sql`** | Empresa, bodegas, cuentas, medios de pago, consecutivos, auditoría. **No toca colores/tallas ni roles.** Aplicada en PROD. |
| **`migrations/20260822180000_inventory_external_location.sql`** | Ubicación `external` para entradas/bajas. Aplicada en PROD. |
| **`migrations/20260822180100_accounting_kpis_inventory_ops.sql`** | KPIs de ventas/proveedores/ganancia + entrada y kardex. Aplicada en PROD. |
| **`migrations/20260822180200_cash_movements.sql`** | Caja/bancos al registrar gastos. Aplicada en PROD. |
| **`migrations/20260822210000_admin_dashboard.sql`** | Dashboard gerencial: `get_admin_dashboard` + cortes diario/semanal/mensual. Aplicada en PROD. |
| **`migrations/20260824120000_inventory_valuation.sql`** | Valor de mercancía al precio de compra, desglosado por bodega (`get_inventory_valuation`). **Aplicada** en PROD. |
| **`migrations/20260824133000_fix_missing_warehouse_stock.sql`** | Tabla `warehouse_stock` + `physical_warehouse_quantity` si no existían. **Aplicada** en PROD. |
| **`migrations/20260824140000_apply_warehouse_stock_delta.sql`** | RPC `apply_warehouse_stock_delta` para registrar stock en bodega física. **Aplicada** en PROD. |
| **`migrations/20260825120000_product_listed_in_store.sql`** | `products.listed_in_store` + RLS: la web de Eluna solo muestra productos de la bodega tienda virtual. **Aplicada** en PROD. |
| **`clear-catalog.sql`** | Vacía productos/categorías/proveedores para recargar desde admin. |
| **`order-inventory.sql`** | Migración incremental (BD antiguas). **Nuevas instalaciones:** solo `schema.sql`. |
| **`migrations/20260526120000_order_inventory.sql`** | Inventario al pedido; **aplicada** en PROD y DEV. En `schema.sql`. |
| **`migrations/20260527120000_product_variant_colors.sql`** | Colores + talla/color únicos; **aplicada** en PROD y DEV. En `schema.sql`. |
| **`migrations/20260527140000_catalog_colors.sql`** | Tabla `catalog_colors` (rojo, negro, azul, vinotinto, rosa, blanco) + filtro catálogo. |
| **`migrations/20260527180000_admin_rls_access.sql`** | Admins leen todos los perfiles y colores del catálogo. |
| **`migrations/20260608190000_vendor_sales.sql`** | Rol vendedor, apartados físicos, `vendor_price`, ventas con confirmación admin. |
| **`migrations/20260609120000_vendor_stock_wallet.sql`** | Inventario por vendedor, cartera, abonos (separado de stock online). |
| **`migrations/20260610120000_product_cost_price.sql`** | `cost_price` (compra), `vendor_price` (mayorista vendedor). |
| **`migrations/20260610130000_round_cop_amounts.sql`** | Redondeo COP (mín. $50). |
| **`migrations/20260611120000_customer_credit_accounting.sql`** | Clientes a crédito, ventas físicas admin, gastos, contabilidad. |
| **`migrations/20260612120000_period_closures.sql`** | Cierres semanales (domingo) y mensuales; arrastre de cartera y ventas por vendedor. |
| **`migrations/20260613120000_vendor_dual_stock_source.sql`** | (Opcional) Base stock_source tienda/físico. |
| **`migrations/20260614120000_vendor_store_sale_deliveries.sql`** | Venta desde tienda → entrega física pendiente; admin aprueba y carga inventario vendedor. |
| **`migrations/20260615120000_inventory_movements.sql`** | Panel inventario unificado, transferencias tienda↔vendedor y historial de movimientos. |
| **`migrations/20260616120000_product_sale_price.sql`** | `sale_price` para precio de oferta en productos. |
| **`migrations/20260617120000_fix_vendor_stock_variant_delete.sql`** | Evita duplicados en `vendor_stock` al editar variantes de producto. |
| **`migrations/20260618120000_category_parent.sql`** | Jerarquía categorías (`parent_id`, `sort_order`). **Aplicada** PROD y DEV. |
| **`migrations/20260619120000_product_novelty_at.sql`** | `novelty_at` Novedades (10 días tras crear/editar admin). **Aplicada** PROD y DEV. |
| **`migrations/20260620120000_add_inversion_mercancia_enum.sql`** | Tipo de gasto `inversion_mercancia`. **Aplicada** PROD y DEV. |
| **`migrations/20260620130000_vendor_custom_charges_and_investment.sql`** | Cargo vendedor fuera de catálogo, editar cartera, reporte inversión mercancía. **Aplicada** PROD y DEV. |
| **`migrations/20260730140000_fix_admin_vendor_id_resolution.sql`** | Preferir `p_vendor_id` si admin selecciona vendedor (fix dual-rol); RPC contabilidad de ledger. **Aplicada** PROD (`eluna`). |
| **`grant-admin.sql`** | Marca `is_admin = true` por correo (añade el de tu compañero). |
| **`grant-vendor.sql`** | Marca `is_vendor = true` por correo (ventas físicas). |
| **`fix-orders-admin.sql`** | Solo si faltan RPC/políticas de admin en una BD vieja (también en `schema.sql`). |

**Edge Functions:** ver **`functions/README.md`** (Wompi, envíos). Config: `config.toml`.

### Aplicar una migración en remoto (PROD o DEV)

```bash
npx supabase link --project-ref TU_REF
npx supabase db query --linked --file supabase/migrations/20260526120000_order_inventory.sql
```

Checklist completo: **[docs/DEPLOY_Y_MIGRACIONES.md](../docs/DEPLOY_Y_MIGRACIONES.md)**.

| Proyecto | Ref |
|----------|-----|
| PROD `eluna` | `mklpiarretlmlopwwfwu` |
| DEV `eluna-dev` | `npqutmlvgyuqjcyhdotu` |

Los scripts sueltos (`add-*.sql`, `run-pending-migrations.sql`, etc.) están en **`archive/`** — ya no se usan; todo está en `schema.sql`.

## Reorganizar tablas (conservar admin y bucket)

Si ya tienes usuario admin y el bucket `product-images`:

1. `reset.sql` — borra productos, categorías, pedidos, proveedores
2. `schema.sql` — recrea tablas y políticas
3. `seed.sql` (opcional)

**No ejecutes** `storage.sql` ni `make-admin.sql` otra vez.

## Desarrollo: proyecto totalmente vacío

1. `reset.sql` o `archive/reset-full.sql` (este último también borra profiles)
2. `schema.sql`
3. Bucket **product-images** + `storage.sql`
4. `seed.sql` (opcional)
5. `make-admin.sql`

Luego recarga la app (`Ctrl+F5`).

## Producción: primera vez

**No ejecutes `reset.sql`** (borraría datos si reejecutas por error).

1. `schema.sql`
2. Bucket `product-images` + `storage.sql`
3. `make-admin.sql`
4. Crea categorías y productos desde el panel Admin (sin `seed.sql` si no quieres demo)

## Cambios futuros (migraciones)

Cuando el esquema en producción ya exista y solo necesites un cambio pequeño:

1. Crea `migrations/YYYYMMDD_descripcion.sql` (ej. `20260524_add_coupons.sql`).
2. Aplica el mismo archivo en staging y luego en producción.
3. Cuando el cambio sea estable, incorpora el SQL en `schema.sql` para instalaciones nuevas (inventario ya incorporado).

Así en prod ejecutas **un solo archivo nuevo**, no toda la lista histórica.

## Producción y más tiendas

Guía completa en texto plano: **`docs/PRODUCCION_Y_CATALOGO_TIENDAS.txt`** (deploy, Wompi, Inter Rapidísimo, réplica por tienda).

## Verificar conexión

```bash
npm run verify:db    # conexión + productos activos
npm run health:db    # chequeo completo (catálogo, pedidos, RPC, checkout)
```

Si `health:db` falla en checkout o columnas, ejecuta **`normalize-db.sql`** (no borra datos).

## Normalizar sin reset

Proyecto con datos que quieres conservar:

1. `normalize-db.sql` — aplica columnas, políticas y funciones faltantes
2. `npm run health:db`
