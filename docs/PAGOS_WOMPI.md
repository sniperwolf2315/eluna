# Configurar Wompi en Eluna

[Wompi](https://wompi.co/) es la pasarela recomendada para Colombia (tarjeta, PSE, Nequi, Bancolombia, sin cuota mensual).

## 1. Cuenta Wompi

1. Regístrate en [comercios.wompi.co](https://comercios.wompi.co/)
2. Completa verificación del comercio
3. En **Desarrolladores → Llaves** copia:
   - **Llave pública** (`pub_test_…` o `pub_prod_…`)
   - **Llave privada** (`prv_test_…`) — solo servidor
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
| `WOMPI_REDIRECT_BASE` | URL de tu tienda, ej. `http://localhost:5173` o `https://tu-dominio.com` |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role (Settings → API) — para webhook |

`SUPABASE_URL` ya lo inyecta Supabase en las funciones.

## 3. Desplegar funciones

```bash
npx supabase login
npx supabase link --project-ref TU_REF

npx supabase functions deploy wompi-checkout --no-verify-jwt
npx supabase functions deploy wompi-webhook --no-verify-jwt
```

`--no-verify-jwt` en el webhook permite que Wompi llame sin JWT de Supabase.

## 4. URL de eventos en Wompi

En el panel Wompi → **Desarrolladores → Eventos**:

```
https://TU_REF.supabase.co/functions/v1/wompi-webhook
```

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
```

Si **no** configuras `VITE_WOMPI_PUBLIC_KEY`, el checkout solo crea el pedido sin pasarela (como antes).

## 7. Producción

- Cambia a llaves `pub_prod_` y secretos `prod_`
- `WOMPI_REDIRECT_BASE=https://tu-dominio-real.com`
- Verifica el webhook con eventos reales
- Revisa comisiones en el contrato Wompi (~2,65% + $700 COP + IVA)
