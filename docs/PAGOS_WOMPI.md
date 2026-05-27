# Configurar Wompi en Eluna

Guía detallada paso a paso: **[WOMPI_PASO_A_PASO.md](./WOMPI_PASO_A_PASO.md)**  
Verificación rápida: `npm run check:wompi`

[Wompi](https://wompi.co/) es la pasarela recomendada para Colombia (tarjeta, PSE, Nequi, Bancolombia, sin cuota mensual).

## 1. Cuenta Wompi

1. Regístrate en [comercios.wompi.co](https://comercios.wompi.co/)
2. Completa verificación del comercio
3. Copia las llaves (ubicación según tu panel; ver [WOMPI_PASO_A_PASO.md](./WOMPI_PASO_A_PASO.md)):
   - **Desarrollo → Desarrolladores** (activa **modo de pruebas** para ver `pub_test_`)
   - o **Mi cuenta → Secretos para integración técnica**
   - **Llave pública** (`pub_test_…` o `pub_prod_…`)
   - **Secreto de integridad** (`test_integrity_…` / `prod_integrity_…`)
   - **Secreto de eventos** (`test_events_…` / `prod_events_…`)

Documentación: https://docs.wompi.co/

## 2. Variables en el proyecto

En `.env` (local):

```env
VITE_WOMPI_PUBLIC_KEY=pub_test_xxxxxxxx
```

En **Supabase → Edge Functions → Secrets**:

| Secret | Valor |
|--------|--------|
| `WOMPI_PUBLIC_KEY` | Misma llave pública |
| `WOMPI_INTEGRITY_SECRET` | Secreto de integridad |
| `WOMPI_EVENTS_SECRET` | Secreto de eventos |
| `WOMPI_REDIRECT_BASE` | URL **pública** de la tienda (`https://tu-dominio.com`). No uses `localhost` (Wompi responde 403) |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave **secret** `sb_secret_…` (Settings → API). No la publishable |

`SUPABASE_URL` ya lo inyecta Supabase en las funciones.

## 3. Desplegar funciones

```bash
npx supabase login
npx supabase link --project-ref TU_REF

npx supabase functions deploy wompi-checkout --no-verify-jwt
npx supabase functions deploy wompi-webhook --no-verify-jwt
npx supabase functions deploy wompi-sync-order --no-verify-jwt
```

`--no-verify-jwt` en el webhook permite que Wompi llame sin JWT de Supabase.

## 4. URL de eventos en Wompi

En el panel Wompi → **Desarrolladores → Eventos** (usa **modo pruebas** si pruebas con `pub_test_`):

| Entorno | URL del webhook |
|---------|-----------------|
| **DEV** (`eluna-dev`, localhost) | `https://npqutmlvgyuqjcyhdotu.supabase.co/functions/v1/wompi-webhook` |
| **PROD** (`eluna`, pages.dev) | `https://mklpiarretlmlopwwfwu.supabase.co/functions/v1/wompi-webhook` |

Solo puedes tener **una** URL activa en el panel. Si pruebas en localhost contra DEV, la URL debe ser la de **DEV**; si apunta a PROD, los pedidos en DEV quedan en `pendiente` aunque Wompi cobre bien.

Activa al menos: `transaction.updated`.

## 5. Probar en sandbox

1. Usa llaves `pub_test_` y secretos `test_`
2. `VITE_WOMPI_PUBLIC_KEY=pub_test_…` en `.env`
3. `npm run dev` → checkout → **Continuar al pago** → botón Wompi
4. En sandbox Wompi usa tarjetas de prueba de su documentación

## 6. Flujo en Eluna

```
Checkout → crea pedido (pendiente) → /pedido/:id/pagar
         → firma en Edge Function → formulario Wompi
         → cliente paga → redirect a /pedido/:id?pago=wompi
         → webhook marca pedido como pagado
         → (respaldo) redirect con ?id=TXN_ID → wompi-sync-order confirma el pago
```

Si **no** configuras `VITE_WOMPI_PUBLIC_KEY`, el checkout solo crea el pedido sin pasarela (como antes).

### Pedido sigue en «pendiente» tras pagar

1. **Webhook (recomendado):** Wompi → Desarrollo → Programadores → **Eventos** → URL  
   `https://TU_REF.supabase.co/functions/v1/wompi-webhook`  
   Activa `transaction.updated` en **modo pruebas** (URL distinta a producción).
2. **Secret:** `SUPABASE_SERVICE_ROLE_KEY` y `WOMPI_EVENTS_SECRET` en Supabase Edge Secrets.
3. **Sin redirect en local:** Wompi no redirige a `localhost`; el webhook es obligatorio en desarrollo.
4. **Sincronizar manualmente** (comprobante Wompi → Transacción #):

```bash
node scripts/sync-wompi-order.mjs PEDIDO_ID email@cliente.com 12101649-1779764455-40232
```

## 7. Producción

- Cambia a llaves `pub_prod_` y secretos `prod_`
- `WOMPI_REDIRECT_BASE=https://tu-dominio-real.com`
- Verifica el webhook con eventos reales
- Revisa comisiones en el contrato Wompi (~2,65% + $700 COP + IVA)
