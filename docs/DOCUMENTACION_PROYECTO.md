# Documentación del proyecto Eluna

Tienda e-commerce para Colombia: catálogo, carrito, checkout, pagos Wompi, panel admin e inventario por talla/color.

**URL producción:** https://eluna-7y4.pages.dev  
**Repositorio:** GitHub → ramas `dev` (desarrollo) y `main` (deploy)

---

## 1. Stack tecnológico

| Capa | Tecnología |
|------|------------|
| Frontend | React 19, TypeScript, Vite 6, React Router 7 |
| Estilos | CSS en `src/index.css` (variables `--primary`, layout responsive) |
| Backend | Supabase: Postgres, Auth, Storage, Edge Functions (Deno) |
| Pagos | Wompi Checkout Web + webhook + sync manual |
| Correos | Resend vía Edge Function `send-order-email` |
| Hosting | Cloudflare Pages (build estático `dist/`) |
| Envíos | Cotización opcional (Skydropx / Inter Rapidísimo) |

---

## 2. Estructura del repositorio

```
ELUNA/
├── src/
│   ├── components/       # UI reutilizable (catálogo, carrito, logo, colores…)
│   ├── context/          # AuthContext, CartContext (localStorage)
│   ├── lib/              # Lógica: productos, pedidos, admin, Wompi, envíos
│   ├── pages/            # Rutas públicas
│   ├── pages/admin/      # Panel administrador
│   ├── types/            # Tipos TypeScript (Product, Order, etc.)
│   └── data/             # Departamentos/municipios Colombia
├── supabase/
│   ├── schema.sql        # Esquema completo (instalación nueva)
│   ├── migrations/       # Cambios incrementales aplicados en remoto
│   ├── functions/        # Edge Functions
│   └── README.md
├── docs/                 # Documentación (este índice: docs/README.md)
├── scripts/              # verify-db, health-check, Wompi, sync pedido
├── public/               # favicon, assets estáticos
└── .env.example
```

---

## 3. Rutas de la aplicación

### Tienda (público)

| Ruta | Página | Descripción |
|------|--------|-------------|
| `/` | HomePage | Inicio |
| `/productos` | ProductsPage | Catálogo con filtros categoría, color, orden |
| `/productos/:slug` | ProductDetailPage | Detalle, tallas/colores, agregar al carrito |
| `/carrito` | CartPage | Carrito |
| `/checkout` | CheckoutPage | Datos envío + crear pedido |
| `/pedido/:id/pagar` | OrderPaymentPage | Botón/formulario Wompi |
| `/pedido/:id` | OrderPage | Estado del pedido (`?email=` invitado) |

**Filtros catálogo (query):** `?categoria=slug`, `?color=rojo`, `?orden=precio-asc|precio-desc|recientes`

### Admin (requiere `profiles.is_admin = true`)

| Ruta | Descripción |
|------|-------------|
| `/admin/login` | Login |
| `/admin` | Pedidos (estado, verificar pago Wompi) |
| `/admin/productos` | Productos, imágenes, tallas, colores, stock |
| `/admin/categorias` | Categorías |
| `/admin/proveedores` | Proveedores (envío por proveedor) |
| `/admin/usuarios` | Crear usuarios y rol admin |
| `/admin/configuracion` | Empresa, bodegas, cuentas y medios de pago |

---

## 4. Modelo de datos (resumen)

### Tablas principales

| Tabla | Uso |
|-------|-----|
| `categories` | Categorías del catálogo |
| `products` | Producto: precio, stock simple, `size_scheme`, `use_colors`, `color_options[]` |
| `product_images` | Hasta 5 imágenes por producto |
| `product_variants` | Stock por talla y/o color (`size_label`, `color_label`) |
| `catalog_colors` | Colores del sistema (rojo, negro, azul, vinotinto, rosa, blanco) + hex para UI |
| `orders` / `order_items` | Pedidos y líneas |
| `profiles` | Perfil usuario + flag `is_admin` |
| `suppliers` | Proveedores para despacho |

### Inventario

- Pedido creado con RPC **`create_order_with_stock`**: descuenta stock al confirmar checkout.
- Pedido **cancelado** en admin: restaura stock (`restore_order_inventory`).
- En catálogo el cliente **solo ve variantes con stock > 0**; tallas no activadas en admin no se guardan.

### Colores

- Tabla `catalog_colors` define colores con flor en UI (filtro y selector).
- Productos con **“Varía por color”**: matriz talla × color o solo color.
- Filtro catálogo: `?color=slug`.

---

## 5. Flujos de negocio

### Compra (cliente)

```mermaid
flowchart LR
  A[Catálogo] --> B[Carrito]
  B --> C[Checkout]
  C --> D[Pedido pendiente]
  D --> E[Wompi]
  E --> F[Webhook / sync]
  F --> G[Pedido pagado]
```

1. Cliente agrega productos (variante = talla/color si aplica).
2. Checkout valida stock y crea pedido (`pendiente`).
3. Redirección a pago Wompi (si `VITE_WOMPI_PUBLIC_KEY` configurada).
4. Wompi notifica **webhook** → estado `pagado`.
5. Respaldo: URL retorno con `?id=TXN` o botón admin **Verificar pago Wompi**.

**Localhost:** Wompi no redirige a `localhost`; el webhook en DEV es obligatorio para marcar pagado.

### Admin

1. Login → Supabase Auth + `profiles.is_admin`.
2. Gestión catálogo, pedidos, usuarios.
3. Cambio de estado pedido: `pendiente` → `pagado` → `enviado` → `entregado` / `cancelado`.

---

## 6. Edge Functions

| Función | Descripción |
|---------|-------------|
| `wompi-checkout` | Firma integridad + datos formulario Wompi |
| `wompi-webhook` | Eventos `transaction.updated` → `pagado` |
| `wompi-sync-order` | Consulta API Wompi por ID transacción |
| `send-order-email` | Correos Resend (creado, pagado, enviado, entregado) |
| `admin-users` | CRUD usuarios admin (service role) |
| `interrapidisimo-quote` | Cotización envío (opcional) |

Detalle: [supabase/functions/README.md](../supabase/functions/README.md)

---

## 7. Autenticación y permisos

- **Clientes:** compra como invitado (email en pedido) o usuario registrado.
- **Admin:** `profiles.is_admin = true` (SQL `make-admin.sql` o `grant-admin.sql`, o panel Usuarios).
- **RLS:** catálogo público lectura; escritura catálogo/pedidos solo admin; pedidos propios por `user_id` o email.

Dar admin a un compañero:

```sql
-- supabase/grant-admin.sql (añadir su correo)
```

---

## 8. Variables de entorno

| Variable | Dónde | Descripción |
|----------|-------|-------------|
| `VITE_SUPABASE_URL` | `.env` / Cloudflare | URL proyecto Supabase |
| `VITE_SUPABASE_ANON_KEY` | `.env` / Cloudflare | Clave publishable |
| `VITE_WOMPI_PUBLIC_KEY` | `.env` / Cloudflare | `pub_test_` o `pub_prod_` |
| `VITE_BRAND_LOGO_URL` | Opcional | Imagen logo header (default: CDN Beacons) |
| `VITE_USE_SHIPPING_API` | Opcional | Cotización envío API |

Secrets Wompi/Resend: solo en **Supabase Edge Functions**, no en el frontend.

---

## 9. Scripts npm

| Comando | Acción |
|---------|--------|
| `npm run dev` | Servidor desarrollo :5173 |
| `npm run build` | Build → `dist/` |
| `npm run preview` | Vista previa del build |
| `npm run verify:db` | Conexión + productos |
| `npm run health:db` | Chequeo RPC y columnas |
| `npm run check:wompi` | Validar config Wompi |
| `npm run test:wompi` | Probar `wompi-checkout` |

Scripts Node en `scripts/`:

- `sync-wompi-order.mjs` — marcar pagado manualmente
- `verify-supabase.mjs`, `health-check.mjs`

---

## 10. Despliegue

### Frontend (automático)

1. Push a rama **`main`** en GitHub.
2. Cloudflare Pages ejecuta `npm run build` y publica `dist/`.
3. Variables `VITE_*` en dashboard Cloudflare.

Guía: [DEPLOY_CLOUDFLARE.md](./DEPLOY_CLOUDFLARE.md)

### Base de datos

- Instalación nueva: `schema.sql` + `storage.sql` + `make-admin.sql`.
- Cambios: archivos en `supabase/migrations/` → `supabase db query -f ... --linked`.

### Edge Functions

Desplegar en el project-ref de PROD (y DEV si aplica). Ver [ENTORNOS.md](./ENTORNOS.md).

---

## 11. Componentes UI destacados

| Componente | Uso |
|------------|-----|
| `BrandLogo` | Logo animado + texto «Eluna» en header |
| `ElunaAnimatedLogo` | Avatar con borde rose-gold y animación |
| `ColorFlower` / `ColorFilter` | Colores del catálogo (flor, no texto) |
| `ProductVariantEditor` | Admin: stock talla/color |
| `SizePicker` | Cliente: elige variante en stock |
| `WompiCheckoutForm` | Form POST a checkout.wompi.co |

---

## 12. Mantenimiento y problemas frecuentes

| Problema | Solución |
|----------|----------|
| Pedido no pasa a `pagado` | Webhook Wompi → URL correcta (DEV/PROD); `npm run check:wompi` |
| Admin no ve colores | Migración `catalog_colors`; Ctrl+F5; `is_admin` en perfil |
| Variantes no se guardan | Migración inventario; `npm run health:db` |
| Error al crear pedido | Ejecutar `order-inventory.sql` o migración 20260526120000 |
| Caché vieja en navegador | Ctrl+F5 o cerrar sesión |
| Wompi 403 en local | Normal: no usar localhost en redirect-url |

---

## 13. Documentación relacionada

- [docs/README.md](./README.md) — índice
- [ENTORNOS.md](./ENTORNOS.md) — DEV vs PROD
- [PAGOS_WOMPI.md](./PAGOS_WOMPI.md)
- [supabase/README.md](../supabase/README.md)

---

*Última actualización: documentación generada para cierre de sprint — Eluna © 2026*
