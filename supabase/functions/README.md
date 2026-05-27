# Edge Functions — Eluna

Funciones serverless en Supabase (Deno). Se despliegan con la CLI de Supabase.

## Resumen

| Función | JWT | Descripción |
|---------|-----|-------------|
| `wompi-checkout` | `false` | Firma de integridad y datos para el formulario Checkout Web de Wompi |
| `wompi-webhook` | `false` | Recibe eventos Wompi (`transaction.updated`) y marca pedidos como `pagado` |
| `wompi-sync-order` | `false` | Consulta estado en API Wompi y actualiza pedido (respaldo si falla el webhook) |
| `send-order-email` | `false` | Envia correos por estado del pedido usando Resend |
| `interrapidisimo-quote` | `true` | Cotización de envío vía Skydropx / Inter Rapidísimo |

Configuración JWT: `supabase/config.toml`.

Código compartido: `_shared/wompi.ts` (helpers Wompi y service role).

## Secrets (Edge Functions → Secrets)

### Wompi (obligatorio para pagos)

| Secret | Descripción |
|--------|-------------|
| `WOMPI_PUBLIC_KEY` | Llave pública (`pub_test_…` / `pub_prod_…`) |
| `WOMPI_INTEGRITY_SECRET` | Secreto integridad (`test_integrity_…` / `prod_integrity_…`) |
| `WOMPI_EVENTS_SECRET` | Secreto eventos (`test_events_…` / `prod_events_…`) |
| `WOMPI_REDIRECT_BASE` | URL pública de la tienda (producción). En local no se usa en redirect (ver abajo) |
| `SERVICE_ROLE_KEY` | Solo si falla el rol automático: clave **secret** del proyecto (`sb_secret_…`) — **no** uses prefijo `SUPABASE_` en Secrets |

`SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` los inyecta Supabase automáticamente. **No** los agregues manualmente en Secrets (el panel rechaza nombres con prefijo `SUPABASE_`).

### Envíos (opcional)

| Secret | Descripción |
|--------|-------------|
| `SKYDROPX_API_KEY` | API Skydropx |
| `INTER_RAPIDISIMO_TEMPLATE_ID` | Origen / bodega en Skydropx |

### Correos (Resend)

| Secret | Descripción |
|--------|-------------|
| `RESEND_API_KEY` | API key de Resend (`re_...`) |
| `RESEND_FROM_EMAIL` | Remitente (`onboarding@resend.dev` en pruebas) |
| `PUBLIC_SITE_URL` | URL pública para enlaces del pedido (ej. `https://eluna-7y4.pages.dev`) |

## Desplegar

```powershell
cd ruta\ELUNA
npx.cmd supabase login
npx.cmd supabase link --project-ref TU_REF
npx.cmd supabase functions deploy wompi-checkout
npx.cmd supabase functions deploy wompi-webhook
npx.cmd supabase functions deploy wompi-sync-order
npx.cmd supabase functions deploy send-order-email
npx.cmd supabase functions deploy interrapidisimo-quote
```

## wompi-checkout

**POST** (invoke desde el frontend con anon key)

```json
{ "orderId": "uuid", "customerEmail": "cliente@mail.com", "redirectBase": "http://localhost:5173" }
```

**Respuesta:** `publicKey`, `amountInCents`, `reference`, `integritySignature`, `redirectUrl`, etc.

- `reference` = `eluna-{orderId}`
- `redirectUrl` solo se genera si `WOMPI_REDIRECT_BASE` (o `redirectBase`) es una URL **pública**.  
  **No** usar `localhost` en `redirect-url`: Wompi/CloudFront responde **403**.

## wompi-webhook

**POST** desde Wompi (sin JWT de Supabase).

URL en panel Wompi (modo pruebas y producción por separado):

```text
https://TU_REF.supabase.co/functions/v1/wompi-webhook
```

Evento: `transaction.updated` con `status: APPROVED` → actualiza `orders.status` a `pagado`.

## wompi-sync-order

**POST** (invoke desde el frontend)

```json
{
  "orderId": "uuid",
  "customerEmail": "cliente@mail.com",
  "wompiTransactionId": "12101649-1779764455-40232"
}
```

Consulta `GET https://sandbox.wompi.co/v1/transactions/{id}` (o producción) y marca el pedido si está `APPROVED`.

Uso: retorno con `?id=` en la URL, o script `node scripts/sync-wompi-order.mjs`.

## interrapidisimo-quote

Requiere JWT de usuario autenticado. Ver `docs/PAGOS_Y_ENVIOS_COLOMBIA.md`.

## Documentación relacionada

- `docs/PAGOS_WOMPI.md` — configuración general
- `docs/WOMPI_PASO_A_PASO.md` — guía para el panel Wompi
- `npm run check:wompi` — verificación local de `.env`
