# Desplegar Eluna en Cloudflare Pages (GitHub → main)

Cada **push a `main`** dispara un build y publica la tienda en una URL HTTPS (`*.pages.dev`).

## Requisitos

- Cuenta [Cloudflare](https://dash.cloudflare.com/sign-up) (gratis)
- Repo en GitHub: `sniperwolf2315/eluna`
- Variables de Supabase y Wompi (sandbox o prod)

## ⚠️ Pages vs Worker (lee esto primero)

En **Workers & Pages** hay **dos productos distintos**:

| Si ves en Settings… | Es… | ¿Sirve para Eluna? |
|---------------------|-----|-------------------|
| `Deploy command: npx wrangler deploy` | **Worker** | **No** |
| `Build output directory: dist` | **Pages** | **Sí** |

Si creaste **eluna** como Worker (Bindings, wrangler deploy, Version command), **bórralo**
y crea de nuevo como **Pages** (pasos abajo). No basta cambiar la rama a `main` en un Worker.

## Paso 1 — Conectar GitHub (solo Pages)

1. Entra a [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages**
2. **Create application** → pestaña o tarjeta **Pages** (no “Worker” ni “Create Worker”)
3. **Connect to Git**
3. Autoriza **GitHub** y elige el repositorio **`eluna`**
4. Configura el proyecto:

| Campo | Valor |
|-------|--------|
| **Project name** | `eluna` (define la URL: `eluna.pages.dev`) |
| **Production branch** | `main` |
| **Framework preset** | None |
| **Build command** | `npm run build` |
| **Build output directory** | `dist` |

5. **Environment variables** (Production) — **Add variable**:

| Variable | Valor |
|----------|--------|
| `VITE_SUPABASE_URL` | `https://mklpiarretlmlopwwfwu.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Tu `sb_publishable_…` (Settings → API en Supabase) |
| `VITE_WOMPI_PUBLIC_KEY` | `pub_test_…` (sandbox) o `pub_prod_…` (producción) |

6. **Save and Deploy**

El primer deploy tarda unos minutos. La URL será algo como:

```text
https://eluna.pages.dev
```

## Paso 2 — Wompi después del deploy

En **Supabase → Edge Functions → Secrets**, actualiza:

```text
WOMPI_REDIRECT_BASE=https://eluna.pages.dev
```

(Sin barra final. Usa la URL exacta que te muestre Cloudflare.)

Redespliega si hiciste cambios en funciones:

```powershell
npx.cmd supabase functions deploy wompi-checkout
```

Con URL pública, Wompi **sí** puede redirigir al cliente tras el pago (a diferencia de `localhost`).

## Paso 3 — Flujo de trabajo (dev → main)

```powershell
git checkout dev
# ... cambios y commits ...
git push origin dev

# Cuando esté listo para producción:
git checkout main
git merge dev
git push origin main
```

Cloudflare construye automáticamente al detectar el push en **`main`**.

Vuelve a desarrollo:

```powershell
git checkout dev
```

## Paso 4 — Verificar el deploy

1. Abre `https://eluna.pages.dev` (o tu nombre de proyecto)
2. Catálogo y productos cargan
3. `/admin/login` — inicio sesión admin
4. Checkout de prueba + Wompi sandbox

Comandos locales antes de merge (opcional):

```powershell
npm.cmd run build
npm.cmd run check:wompi
```

## SPA (rutas React)

Cloudflare Pages **no necesita** `public/_redirects`. Sin `404.html` en la raíz, Pages trata el sitio como SPA y sirve `index.html` para rutas como `/productos` o `/admin` al recargar.

(Si despliegas en **Netlify**, añade `public/_redirects` con `/* /index.html 200`.)

## Preview de ramas (opcional)

En el proyecto Pages → **Settings** → **Builds** puedes activar **Preview deployments** para la rama `dev`. Así cada push a `dev` genera una URL temporal sin tocar producción.

## Dominio propio (más adelante)

1. Cloudflare → **Registrar dominio** o traer uno existente
2. Pages → tu proyecto → **Custom domains** → Add
3. Actualiza `WOMPI_REDIRECT_BASE` al dominio final
4. Variables `VITE_*` no cambian (mismo Supabase)

## Errores frecuentes

| Problema | Solución |
|----------|----------|
| Build falla en Cloudflare | Revisa log; suele ser `tsc` — prueba `npm run build` en local |
| Página en blanco | Faltan `VITE_SUPABASE_URL` o `VITE_SUPABASE_ANON_KEY` en variables |
| Wompi 403 en checkout | No uses `localhost` en redirect; usa URL `pages.dev` |
| Admin no carga pedidos | Ejecuta `fix-orders-admin.sql` en Supabase si falta el RPC |
| Deploy no se dispara | Confirma que el push fue a **`main`**, no solo a `dev` |

## Node en Cloudflare

Si el build pide versión de Node, en **Settings → Environment variables** añade:

| Variable | Valor |
|----------|--------|
| `NODE_VERSION` | `20` |

(O en **Build configuration** → **Build watch paths** según tu panel.)
