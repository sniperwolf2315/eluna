# Despliegue y migraciones Eluna

Guía operativa para subir cambios a **DEV**, **PROD** y aplicar SQL en Supabase.

## Referencias rápidas

| | DEV | PROD |
|---|-----|------|
| **Supabase** | `eluna-dev` | `eluna` |
| **Project ref** | `npqutmlvgyuqjcyhdotu` | `mklpiarretlmlopwwfwu` |
| **Rama Git** | `dev` | `main` |
| **URL tienda** | http://localhost:5173 | https://eluna-7y4.pages.dev |
| **Deploy frontend** | manual (`npm run dev`) | push a `main` → Cloudflare Pages |

## Flujo estándar (código + BD)

```bash
# 1. Desarrollo en dev
git checkout dev
# ... cambios y commits ...
git push origin dev

# 2. Migración nueva (si existe archivo en supabase/migrations/)
npx supabase link --project-ref npqutmlvgyuqjcyhdotu
npx supabase db query --linked --file supabase/migrations/NOMBRE.sql

npx supabase link --project-ref mklpiarretlmlopwwfwu
npx supabase db query --linked --file supabase/migrations/NOMBRE.sql

# 3. Producción (frontend)
git checkout main
git merge dev
git push origin main          # → deploy automático Cloudflare
git checkout dev
```

Tras cada migración aplicada en remoto: actualizar la tabla de estado en [supabase/README.md](../supabase/README.md) y, si aplica, [schema.sql](../supabase/schema.sql) para instalaciones nuevas.

## Cómo crear una migración nueva

1. Crear `supabase/migrations/YYYYMMDD_descripcion.sql` (idempotente: `if not exists`, `create or replace`).
2. Probar en **DEV** con el comando de arriba.
3. Incorporar el cambio en **schema.sql** para proyectos desde cero.
4. Documentar la fila en **supabase/README.md**.
5. Aplicar en **PROD** antes o junto con el merge a `main`.

## Migraciones en `migrations/` (estado)

| Archivo | Descripción | DEV | PROD |
|---------|-------------|-----|------|
| `20260526120000_order_inventory.sql` | Inventario al confirmar pedido | ✅ | ✅ |
| `20260527120000_product_variant_colors.sql` | Colores en variantes | ✅ | ✅ |
| `20260527140000_catalog_colors.sql` | Tabla `catalog_colors` | ✅ | ✅ |
| `20260527180000_admin_rls_access.sql` | RLS admin perfiles/colores | ✅ | ✅ |
| `20260613120000_vendor_dual_stock_source.sql` | Stock tienda/físico vendedor | ✅ | ✅ |
| `20260614120000_vendor_store_sale_deliveries.sql` | Entregas venta tienda | ✅ | ✅ |
| `20260615120000_inventory_movements.sql` | Movimientos inventario | ✅ | ✅ |
| `20260616120000_product_sale_price.sql` | Columna `sale_price` (ofertas) | ✅ | ✅ |
| `20260617120000_fix_vendor_stock_variant_delete.sql` | Fix variantes + vendor_stock | ✅ | ✅ |
| `20260618120000_category_parent.sql` | `parent_id`, `sort_order` categorías | ✅ | ✅ |
| `20260619120000_product_novelty_at.sql` | `novelty_at` sección Novedades | ✅ | ✅ |
| `20260620120000_add_inversion_mercancia_enum.sql` | Gasto `inversion_mercancia` | ✅ | ✅ |
| `20260620130000_vendor_custom_charges_and_investment.sql` | Cargo custom vendedor, editar ledger, contabilidad | ✅ | ✅ |
| `20260730140000_fix_admin_vendor_id_resolution.sql` | Fix admin+vendedor: cartera/stock del vendedor seleccionado; movimientos en contabilidad | ⏸ (proyecto inactivo) | ✅ |
| `20260822160000_erp_foundation.sql` | Empresa, bodegas, tesorería, consecutivos, auditoría (sin tocar colores/tallas) | ⏳ | ✅ |
| `20260822180000_inventory_external_location.sql` | Ubicación `external` para entradas/bajas de inventario | ⏳ | ✅ |
| `20260822180100_accounting_kpis_inventory_ops.sql` | KPIs ventas/proveedores/ganancia + entrada/kardex | ⏳ | ✅ |
| `20260822180200_cash_movements.sql` | Movimientos de caja al registrar gastos | ⏳ | ✅ |
| `20260824120000_inventory_valuation.sql` | Valor de mercancía por bodega (precio de compra) | ⏳ | ✅ |
| `20260824133000_fix_missing_warehouse_stock.sql` | Crea `warehouse_stock` si faltaba (fix overview) | ⏳ | ✅ |
| `20260824140000_apply_warehouse_stock_delta.sql` | Ajuste de stock por bodega física | ⏳ | ✅ |
| `20260825120000_product_listed_in_store.sql` | `listed_in_store`: solo bodega tienda virtual en la web | ⏳ (eluna-dev INACTIVE) | ✅ |

> Actualizar ✅ al aplicar una migración nueva en cada entorno.

### Limpieza de datos de prueba en PROD

Script: `supabase/clear-sales-test-data.sql` — ejecutado en PROD (jun 2026). Tras usarlo, revisar stock manualmente en **Control inventario** / **Productos**.

## Funcionalidades ligadas a BD recientes

### Categorías jerárquicas (`20260618120000`)

- Tabla `categories`: `parent_id`, `sort_order`.
- Admin: categorías principales + subcategorías en lista desplegable.
- Tienda: `CategoryTreeNav` filtra por rama de categoría.

### Novedades con ventana de 10 días (`20260619120000`)

- Columna `products.novelty_at` (no usar `updated_at`: los pedidos también lo actualizan).
- **Crear** producto → `novelty_at = now()`.
- **Editar** en admin → `novelty_at = now()` → reaparece en Novedades 10 días.
- Tienda: `fetchNewProducts()` filtra `novelty_at >= hace 10 días`.

### Navbar de categorías (solo frontend, sin migración)

Cambios en `Layout.tsx`, `CategoryTreeNav.tsx`, `PriceSort.tsx`, `index.css`:

| Elemento | Comportamiento |
|----------|----------------|
| **Barra principal** | Ofertas, Novedades y categorías raíz; paleta taupe/crema; hover con mini-tarjeta lunar |
| **Subcategorías** | Segunda franja solo con hover en la navbar; se ocultan al salir o al hacer scroll |
| **Scroll** | Deslizar con el dedo (móvil) o arrastrar con mouse (PC); flechas ‹ › cuando hay contenido oculto |
| **Ordenar** | Botón compacto con icono de sort; menú desplegable; fijo a la derecha de la barra |
| **Color** | Filtro por color **quitado** de la navbar (solo queda `?orden=` en URL) |

Archivos clave: `src/components/Layout.tsx`, `CategoryTreeNav.tsx`, `PriceSort.tsx`, `src/index.css`.

### Vendedores y contabilidad (`2026062012*`)

- **Cargo fuera de catálogo:** admin registra monto + motivo → aparece en cartera del vendedor.
- **Editar movimientos:** admin puede corregir descripción y monto de cargos/asignaciones.
- **Inversión en mercancía:** tipo de gasto en Contabilidad; suma a gastos del período.
- RPC: `assign_vendor_custom_charge`, `update_vendor_ledger_entry`, `get_accounting_report` (campo `merchandise_investment`).

## Verificación post-deploy

```bash
npm run build
npm run verify:db    # con .env apuntando al entorno a probar
npm run health:db
```

En admin: crear/editar categoría, crear/editar producto y comprobar secciones **Ofertas**, **Novedades** e inicio.

En tienda (PROD o local):

1. Navbar: deslizar lateralmente; flechas si hay overflow.
2. Hover en categoría con hijos → subcategorías; salir de la barra → se ocultan.
3. Botón ordenar (icono) → Menor/Mayor precio / Más recientes; URL `?orden=`.

En admin:

1. Vendedores → cargo fuera de catálogo y editar movimientos de cartera.
2. Contabilidad → registrar inversión en mercancía; ver métrica en resumen.

## Edge Functions

Si cambian funciones en `supabase/functions/`, desplegar en **cada** proyecto:

```bash
npx supabase link --project-ref TU_REF
npx supabase functions deploy wompi-checkout --no-verify-jwt
npx supabase functions deploy wompi-webhook --no-verify-jwt
npx supabase functions deploy wompi-sync-order --no-verify-jwt
npx supabase functions deploy send-order-email --no-verify-jwt
npx supabase functions deploy admin-users
npx supabase functions deploy interrapidisimo-quote
```

Ver [ENTORNOS.md](./ENTORNOS.md) y [supabase/functions/README.md](../supabase/functions/README.md).

## Historial de despliegues relevantes

| Fecha | Rama / commit | Notas |
|-------|---------------|-------|
| 2026-08-25 | `main` ← `dev` | `listed_in_store` + `apply_warehouse_stock_delta` en PROD; tienda online solo bodega tienda virtual |
| 2026-06-10 | `main` `d858e17` ← `dev` `e09d7f1` | Navbar scroll manual + flechas; cargos vendedor; inversión mercancía; limpieza ventas prueba PROD |
| 2026-05-26 | `main` `5b9e132` ← `dev` `ab59f75` | Navbar Dafiti-style, ordenar compacto, sin filtro color |
| 2026-05-26 | `main` ← `dev` | Hero, WhatsApp, categorías, fondo lunar, admin categorías, `novelty_at` |

## Sesión 2026-05-26 — cierre del día

**Desplegado:** frontend DEV (`dev` `ab59f75`) y PROD (`main` `5b9e132` → Cloudflare). **Sin migraciones SQL** nuevas.

**Incluye:**

- Navbar horizontal con categorías, subcategorías on-hover y efectos lunares.
- Carrusel automático (derecha → izquierda) cuando hay overflow; velocidad ~18 px/s.
- Ordenar en botón discreto con icono; sin filtro por color en navbar.
- Página catálogo sin toolbar duplicado.

**Pendiente para otra sesión (opcional):**

- Flechas ‹ › en bordes del carrusel para quien prefiera clic.
- Ajuste responsive fino del botón ordenar en móvil muy estrecho.
- Organizar categorías planas en admin como principales/subcategorías (manual en panel).
