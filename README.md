# Eluna — Tienda online

Tienda e-commerce con **React + Vite + TypeScript + Supabase**, pensada para desplegar gratis en **Cloudflare Pages** (o migrar a otro hosting estático).

## Stack

| Capa | Tecnología |
|------|------------|
| Frontend | React 19, Vite 6, React Router |
| Backend | Supabase (Postgres, Auth, Storage) |
| Hosting | Cloudflare Pages / Netlify / Vercel |
| Pagos | Wompi (Checkout Web + webhook) |

## Estructura del proyecto

```
ELUNA/
├── src/
│   ├── components/     # Layout, tarjetas, badges
│   ├── context/        # Carrito y autenticación
│   ├── lib/            # Supabase, productos, pedidos, admin
│   ├── pages/          # Tienda pública
│   └── pages/admin/    # Panel administrador
├── supabase/
│   ├── functions/      # Edge Functions (Wompi, envíos)
│   ├── reset.sql       # Borrar todo (solo dev)
│   ├── schema.sql      # Esquema completo (prod y dev)
│   ├── normalize-db.sql
│   ├── fix-orders-admin.sql
│   ├── storage.sql     # Políticas del bucket de imágenes
│   ├── seed.sql        # Datos demo (opcional)
│   ├── make-admin.sql  # Promover usuario a admin
│   └── README.md       # Orden de ejecución y migraciones
├── docs/
│   ├── README.md                    # Índice de documentación
│   ├── DOCUMENTACION_PROYECTO.md    # Guía completa del proyecto
│   ├── ENTORNOS.md                  # DEV vs PROD (Supabase, Wompi)
│   ├── PAGOS_WOMPI.md
│   └── DEPLOY_CLOUDFLARE.md
├── scripts/            # Verificación DB y pruebas Wompi
├── public/
└── .env.example
```

## Requisitos

- Node.js 20+ y npm
- Cuenta en [Supabase](https://supabase.com) (gratis)
- Cuenta en [Cloudflare](https://dash.cloudflare.com) o GitHub (para deploy)

## 1. Instalar dependencias

```bash
cd ELUNA
npm install
```

## 2. Configurar Supabase

1. Crea un proyecto en [supabase.com](https://supabase.com).
2. Ve a **SQL Editor** y ejecuta **`supabase/schema.sql`** (un solo archivo con todo el esquema).
3. Ve a **Storage** → crea un bucket llamado `product-images` (marca **Public bucket**).
4. Ejecuta **`supabase/storage.sql`** en el SQL Editor.
5. Opcional: **`supabase/seed.sql`** (producto y categorías de prueba).
6. En **Project Settings → API**, copia:
   - Project URL → `VITE_SUPABASE_URL`
   - `anon` `public` key → `VITE_SUPABASE_ANON_KEY`

```bash
cp .env.example .env
# Edita .env con tus valores
```

## 3. Crear usuario administrador

1. **Authentication → Users → Add user** (email + contraseña).
2. Ejecuta `supabase/make-admin.sql` cambiando el email por el tuyo.

**Reorganizar tablas (mantiene admin y bucket):** `reset.sql` → `schema.sql`. Detalle en `supabase/README.md`.

**Documentación completa:** [docs/DOCUMENTACION_PROYECTO.md](./docs/DOCUMENTACION_PROYECTO.md) · [docs/README.md](./docs/README.md)  
**Entornos DEV/PROD:** [docs/ENTORNOS.md](./docs/ENTORNOS.md)  
**Pagos Wompi:** [docs/PAGOS_WOMPI.md](./docs/PAGOS_WOMPI.md) · `npm run check:wompi`  
**Producción:** [docs/DEPLOY_CLOUDFLARE.md](./docs/DEPLOY_CLOUDFLARE.md)

## 4. Desarrollo local

```bash
npm run dev
```

Abre http://localhost:5173

| Ruta | Descripción |
|------|-------------|
| `/` | Inicio |
| `/productos` | Catálogo |
| `/productos/:slug` | Detalle |
| `/carrito` | Carrito |
| `/checkout` | Checkout |
| `/pedido/:id/pagar` | Pago con Wompi |
| `/pedido/:id` | Estado del pedido |
| `/admin/login` | Login admin |
| `/admin` | Pedidos |
| `/admin/productos` | CRUD productos |

## 5. Ramas Git (dev / main)

| Rama | Uso |
|------|-----|
| **`dev`** | Desarrollo diario: features, pruebas, Wompi sandbox, cambios en curso. |
| **`main`** | Punto estable listo para revisar y **paso a producción** (deploy, llaves `pub_prod_`, etc.). |

Flujo recomendado:

```bash
# Trabajar siempre en dev
git checkout dev
# ... commits ...
git push origin dev

# Cuando un bloque esté probado y documentado, integrar a main
git checkout main
git merge dev
git push origin main
git checkout dev
```

- **Producción (Cloudflare Pages, etc.):** conectar el deploy a la rama **`main`**.
- **Local:** `git checkout dev` y `npm run dev`.

## 6. Desplegar en Cloudflare Pages

Guía paso a paso (GitHub → deploy automático en `main`): **[docs/DEPLOY_CLOUDFLARE.md](./docs/DEPLOY_CLOUDFLARE.md)**

Resumen:

1. [Cloudflare Dashboard](https://dash.cloudflare.com) → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Selecciona el repositorio `eluna` y la rama de producción **`main`**.
3. Configuración de build:

| Campo | Valor |
|-------|-------|
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node version | 20 |

4. **Environment variables** (Production):

```
VITE_SUPABASE_URL=https://xxx.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_...
VITE_WOMPI_PUBLIC_KEY=pub_prod_...
```

5. Despliega las Edge Functions de Wompi en Supabase (ver `supabase/functions/README.md`).
6. Deploy. Tu tienda quedará en `https://eluna.pages.dev` (o tu dominio custom).

### SPA (rutas de React)

El archivo `public/_redirects` ya incluye la regla para que todas las rutas sirvan `index.html`.

## 7. Desplegar en otro hosting

El build genera archivos estáticos en `dist/`. Cualquier host estático funciona:

```bash
npm run build
# Sube la carpeta dist/
```

| Hosting | Notas |
|---------|--------|
| **Netlify** | Mismo build; variables `VITE_*` en UI |
| **Vercel** | Importar repo; framework Vite |
| **VPS + Nginx** | Servir `dist/` con `try_files $uri /index.html` |

Solo cambias las variables de entorno; el código no cambia.

## 8. Migrar base de datos (futuro)

Supabase usa Postgres estándar. Para migrar:

1. Export backup desde Supabase Dashboard.
2. Import en Neon, Railway, o Postgres en VPS.
3. Actualiza `VITE_SUPABASE_URL` y keys (o adapta el cliente a tu API).

## Funcionalidades actuales

- Catálogo con filtros (categoría, color, orden) e inventario por talla/color
- Checkout, pedidos invitado o registrado, descuento de stock al crear pedido
- Pagos **Wompi** (checkout, webhook, sync manual)
- Correos de pedido vía **Resend** (`send-order-email`)
- Panel admin: productos, categorías, proveedores, pedidos, usuarios
- Logo animado en header (configurable con `VITE_BRAND_LOGO_URL`)

## Próximos pasos

- [ ] Dominio propio en Cloudflare
- [ ] Optimizar imágenes (WebP) al subir

## Scripts

| Comando | Acción |
|---------|--------|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción |
| `npm run preview` | Vista previa del build |
| `npm run verify:db` | Comprueba conexión Supabase |
| `npm run health:db` | Chequeo catálogo, pedidos y RPC |
| `npm run check:wompi` | Verifica `.env` y URL del webhook |
| `npm run test:wompi` | Prueba crear pedido + `wompi-checkout` |

## Licencia

Proyecto privado — Eluna © 2026
