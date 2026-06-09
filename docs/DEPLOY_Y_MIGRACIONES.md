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

> Actualizar ✅ al aplicar una migración nueva en cada entorno.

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

## Verificación post-deploy

```bash
npm run build
npm run verify:db    # con .env apuntando al entorno a probar
npm run health:db
```

En admin: crear/editar categoría, crear/editar producto y comprobar secciones **Ofertas**, **Novedades** e inicio.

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
| 2026-05-26 | `main` ← `dev` | Hero, WhatsApp, categorías, fondo lunar, admin categorías, `novelty_at` |
