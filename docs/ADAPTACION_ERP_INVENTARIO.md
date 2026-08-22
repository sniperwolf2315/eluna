# Adaptación ERP Eluna — inventario, ventas, crédito y contabilidad

Documento de diseño para adaptar el requerimiento funcional al sistema **ya existente**: tienda online, panel admin/vendedor, colores, tallas y autenticación. No sustituye la revisión de un contador para impuestos y facturación electrónica DIAN.

**Punto de rollback (2026-08-22)**

| Qué | Cómo |
|-----|------|
| Código | Tag git `rollback-pre-erp-20260822` |
| Datos | Esquema Postgres `backup_pre_erp_20260822` (se crea al vaciar inventario/contabilidad) |
| Restaurar datos | `supabase/restore-pre-erp-snapshot.sql` |
| Restaurar código | `git checkout rollback-pre-erp-20260822` |

---

## 1. Qué hay hoy en Eluna

Eluna ya no es solo un catálogo: es tienda + operación de vendedores.

### Conservado (no se reescribe)

| Pieza | Cómo está |
|-------|-----------|
| **Usuarios** | Supabase Auth + `profiles` (`is_admin`, `is_vendor`). Alta/edición en `/admin/usuarios` vía Edge Function `admin-users`. |
| **Roles actuales** | Admin ve todo el panel. Vendedor ve inventario propio, movimientos, cartera y apartados. `is_staff` = admin o vendedor. |
| **Colores** | Tabla `catalog_colors` (rojo, negro, azul, vinotinto, rosa, blanco) + flor en UI. |
| **Tallas** | `size_scheme`: `none` / `nino` (0–16) / `adulto` (XS–XL). SKU operativo = `product_variants` único por `(producto, talla, color)`. |
| **Tienda online** | Catálogo, carrito, checkout, Wompi, pedidos `orders`. |
| **Precios de producto** | `price` (público), `sale_price` (oferta), `cost_price` (compra, admin), `vendor_price` (mayorista / deuda al entregar). |

### Operación que ya cubre parte del requerimiento

| Requerimiento | Implementación actual | Brecha |
|---------------|----------------------|--------|
| Mercancía por ubicación | Tienda (`products` / `product_variants.stock`) y cada vendedor (`vendor_stock`) | No hay bodegas extra ni tránsito/averiados/reservas como ubicaciones |
| Entrega a vendedor ≠ venta | Traslado en Control inventario / asignación en Vendedores | Falta documento formal de entrega con aceptación |
| Kardex | `inventory_movements` solo de traslados tienda↔vendedor | Faltan tipos: compra, ajuste, pérdida, venta, devolución |
| Crédito cliente | `store_customers` + `customer_accounts` + ledger | Sin cuotas, antigüedad, ni cupo vs mora parametrizado |
| Crédito vendedor | `vendor_accounts.credit_limit` + ledger | Un solo cupo (no separa mercancía vs deuda vs cupo a clientes) |
| Ventas | Online (Wompi), físicas admin, apartados vendedor | Sin pago mixto, consecutivos por tipo, ni estados completos |
| Caja / bancos | No hay tesorería | Wompi es el único medio estructurado |
| Compras | Proveedores de despacho, no OC de inventario | Compra no entra automáticamente al stock |
| Contabilidad | Gastos + cierres semanales/mensuales + reporte de flujos | No hay plan de cuentas ni partida doble |
| Auditoría | Quien crea el movimiento en algunas tablas | Sin bitácora anterior/nuevo valor |

---

## 2. Decisiones de negocio (según Eluna, no el documento genérico)

Respuestas fijas para no rediseñar lo que ya opera:

1. **El vendedor recibe mercancía en custodia**, no la compra. La entrega no es venta.
2. **La venta nace** cuando el vendedor confirma (apartado → confirmado) o el admin registra venta física, o el cliente paga en la tienda online.
3. **Roles v1:** se mantienen Admin y Vendedor. Contador, cajero, bodega y auditor se agregan después como permisos, sin romper `is_admin` / `is_vendor`.
4. **Costos y utilidad:** solo admin.
5. **Precios y descuentos:** solo admin (el vendedor usa `vendor_price` / precio de venta registrado en la línea).
6. **Pagos parciales:** sí (abonos de cartera).
7. **Pagos mixtos, saldo a favor, caja y bancos:** se agregan (no existían).
8. **Separados:** los apartados del vendedor se conservan y se alinean al módulo de reservas.
9. **Comisión:** no se paga aún; cuando se active, por defecto **sobre recaudo**, no sobre venta a crédito.
10. **Facturación electrónica DIAN:** fuera de esta etapa.
11. **Códigos de barras / etiquetas / app nativa:** fase posterior.
12. **Un punto de venta online** + inventario de cada vendedor. Bodega física adicional se parametriza en `warehouses`.

Colores y tallas **no se cambian**: ni catálogo de colores, ni listas niño/adulto, ni la clave talla×color de variantes.

---

## 3. Qué se vació en base de datos

Script: `supabase/reset-inventory-accounting-keep-users.sql`

| Se queda | Se borra o se pone en 0 |
|----------|-------------------------|
| **Usuarios registrados** (`auth.users` + `profiles`, admin y vendedor, mismas claves) | Pedidos online |
| Colores del catálogo | Ventas físicas y apartados |
| **Productos, fotos y variantes** (mismos IDs, nombres, tallas, colores, URLs) | Stock tienda y `vendor_stock` → **0** |
| Categorías, proveedores, `catalog_colors` | Movimientos, clientes crédito de tienda, gastos, cierres |
| Ficha `vendor_accounts` (el vendedor sigue existiendo) | Saldo de cartera del vendedor → 0 |

Si desapareciera un usuario, un producto o una imagen, el script **aborta** y no aplica el reset.

El catálogo permanece cargado para no recargar la tienda. Solo las **cantidades** quedan en cero.

---

## 4. Mapeo de módulos (requerimiento → Eluna)

| Módulo del documento | Destino en Eluna |
|----------------------|------------------|
| 1 Configuración empresa | Nueva: `company_settings` + `/admin/configuracion` |
| 2 Usuarios y seguridad | Actual `profiles` + `admin-users`; auditoría nueva `audit_log` |
| 3 Catálogo | Actual `products` / `product_variants` / `catalog_colors` |
| 4 Inventario | Evolucionar `inventory_movements` + `warehouses`; stock sigue siendo consecuencia de movimientos |
| 5 Entrega a vendedores | Actual traslado + documento de entrega (siguiente fase) |
| 6 Cupos vendedor | Extender `vendor_accounts` (mercancía / deuda / crédito a clientes) |
| 7 Clientes | Evolucionar `store_customers` (terceros) |
| 8–9 Ventas y crédito | Unificar online + física + vendedor; no duplicar `orders` |
| 10–12 Pagos, caja, bancos | Nuevas `payment_methods` y `financial_accounts` |
| 13–14 Compras y CxP | Nueva (después de inventario limpio) |
| 15 Gastos | Actual `business_expenses` (se ampliará categorías) |
| 16–19 Devoluciones, separados, comisiones, conteos | Sobre el modelo de movimientos |
| 20–24 Contabilidad e impuestos | Fase 8: plan de cuentas; no se exige doble registro operativo |
| 25 Consecutivos | `document_sequences` |
| 26 Cierres | Actual `accounting_period_closures` se alineará al nuevo mayor |
| 27–32 Reportes y tablero | Sobre kardex y tesorería, sin romper el panel actual |
| 41 Combos | Después de kardex estable |

---

## 5. Principio de inventario (obligatorio)

Nunca editar el saldo como dato maestro.

- Tienda: `product_variants.stock` / `products.stock` = suma de movimientos a la ubicación tienda.
- Vendedor: `vendor_stock.quantity` = suma de movimientos a ese vendedor.
- Cada línea de stock se identifica por **producto + talla + color** (variante actual).

La primera carga real debe ser un movimiento de **entrada inicial** (conteo o compra), no un UPDATE de stock en admin — el formulario de producto puede seguir mostrando stock, pero los ajustes masivos irán por movimientos.

---

## 6. Fases de implementación (orden real)

| Fase | Estado | Contenido |
|------|--------|-----------|
| 0 Rollback + reset | Hecho en este cambio | Tag, snapshot SQL, vaciar operación |
| 1 Maestros | Hecho | Empresa, bodegas, medios de pago, cuentas, consecutivos, bitácora. Catálogo y usuarios intactos |
| 2 Inventario | Hecho | Tipos de movimiento, kardex, entrada inicial, ajustes; el saldo no se edita a mano |
| 3 Vendedores | | Documento de entrega, cupos separados, liquidación |
| 4 Ventas | | Contado/crédito/mixto; tienda online sigue Wompi |
| 5 Cartera | | Cuotas, vencimientos, bloqueos |
| 6 Compras | | Entrada de mercancía + CxP |
| 7 Tesorería | | Caja, Nequi, bancos, arqueo |
| 8 Contabilidad | | Plan de cuentas y asiento automático (con contador) |
| 9 Reportes | | Dashboard y Excel |
| 10 Auditoría | | Permisos finos y backups |

---

## 7. Integridad que se mantiene

- No borrar ventas ni movimientos cerrados: anular con documento inverso.
- No vender stock reservado ni la última unidad dos veces (RPC con bloqueo, como `create_order_with_stock`).
- Débitos = créditos cuando exista comprobante contable.
- COP y redondeo actuales (`normalizeCop` / mínimo $50) se conservan.
