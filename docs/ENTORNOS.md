# Entornos Eluna (DEV y PROD)

Eluna usa **dos proyectos Supabase** y **un frontend** en Cloudflare Pages.

## Resumen

| | **Desarrollo (DEV)** | **Producción (PROD)** |
|---|----------------------|------------------------|
| **Supabase** | `eluna-dev` | `eluna` |
| **Project ref** | `npqutmlvgyuqjcyhdotu` | `mklpiarretlmlopwwfwu` |
| **Uso** | `localhost`, pruebas Wompi sandbox | Tienda pública |
| **Rama Git** | `dev` | `main` (deploy Cloudflare) |
| **URL tienda** | http://localhost:5173 | https://eluna-7y4.pages.dev |
| **Wompi** | Llaves `pub_test_` | Llaves `pub_prod_` (cuando actives cobro real) |

## Cómo no mezclar DEV y PROD

| Archivo | Uso |
|---------|-----|
| **`.env.development`** | `npm run dev` → siempre **eluna-dev** |
| **Cloudflare Pages (Production)** | Push a `main` → siempre **eluna** (PROD) |
| **`.env.production.local`** | Opcional. Solo si haces `npm run build` en tu PC contra PROD. No se sube a Git. |

No pongas la URL de PROD en `.env` ni en `.env.development`.

Si **eluna-dev** aparece como `INACTIVE`, restaúralo en el dashboard (proyectos Free se pausan por inactividad):

1. Abre [eluna-dev](https://supabase.com/dashboard/project/npqutmlvgyuqjcyhdotu)
2. Pulsa **Restore project** / **Resume project**
3. Espera a que el estado sea `ACTIVE_HEALTHY` (1–2 minutos)

```env
# .env.development (local)
VITE_SUPABASE_URL=https://npqutmlvgyuqjcyhdotu.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_...
VITE_WOMPI_PUBLIC_KEY=pub_test_...
```

## Cloudflare Pages (frontend)

Variables en **Production** del proyecto Pages:

```
VITE_SUPABASE_URL=https://mklpiarretlmlopwwfwu.supabase.co
VITE_SUPABASE_ANON_KEY=...
VITE_WOMPI_PUBLIC_KEY=pub_prod_...   # o vacío si pagos manuales
VITE_BRAND_LOGO_URL=...            # opcional
```

Cada push a **`main`** dispara un deploy automático.

## Supabase Edge Functions

Despliega las funciones **en cada proyecto** donde trabajes:

```bash
npx supabase link --project-ref TU_REF
npx supabase functions deploy wompi-checkout --no-verify-jwt
npx supabase functions deploy wompi-webhook --no-verify-jwt
npx supabase functions deploy wompi-sync-order --no-verify-jwt
npx supabase functions deploy send-order-email --no-verify-jwt
npx supabase functions deploy admin-users
npx supabase functions deploy interrapidisimo-quote
```

Secrets Wompi y Resend: **Dashboard → Edge Functions → Secrets** (valores distintos en DEV y PROD).

## Webhook Wompi

Solo una URL activa en el panel Wompi a la vez:

| Entorno | URL webhook |
|---------|-------------|
| DEV | `https://npqutmlvgyuqjcyhdotu.supabase.co/functions/v1/wompi-webhook` |
| PROD | `https://mklpiarretlmlopwwfwu.supabase.co/functions/v1/wompi-webhook` |

Si pruebas en localhost con BD DEV, la URL del webhook debe ser la de **DEV**.

## Migraciones SQL

Aplica cada archivo nuevo en **ambos** proyectos (o solo en el que uses):

```bash
npx supabase link --project-ref TU_REF
npx supabase db query --linked --file supabase/migrations/NOMBRE.sql
```

- Lista de archivos: [supabase/README.md](../supabase/README.md)
- **Checklist despliegue + estado migraciones:** [DEPLOY_Y_MIGRACIONES.md](./DEPLOY_Y_MIGRACIONES.md)

### Reglas de negocio recientes (BD)

- **Categorías:** `parent_id` / `sort_order`; subcategorías en admin con lista desplegable.
- **Novedades:** columna `products.novelty_at`; al editar producto en admin se renueva la ventana de 10 días (no usa `created_at` ni `updated_at`).
- **Tienda virtual:** `products.listed_in_store`; solo productos cargados en la bodega tienda virtual aparecen en la web / Novedades.

## Flujo de trabajo Git

```bash
git checkout dev
# desarrollo, commits
git push origin dev

git checkout main
git merge dev
git push origin main    # → deploy Cloudflare
git checkout dev
```
