# Wompi en Eluna — paso a paso (después de entrar al panel)

## Paso 1 — Copiar llaves en Wompi

> **¿No ves “Desarrolladores”?** El menú de Wompi cambió según el tipo de cuenta. En la guía antigua decía “Desarrolladores → Llaves”; hoy suele estar en **Desarrollo**, **Mi cuenta** o dentro de **Recibir pagos**. Ver la sección [No encuentro Desarrolladores](#no-encuentro-desarrolladores) al final.

Necesitas estos valores (modo **pruebas** primero):

| En Wompi | Prefijo ejemplo | Dónde va en Eluna |
|----------|-----------------|------------------|
| Llave pública | `pub_test_…` | `.env` → `VITE_WOMPI_PUBLIC_KEY` |
| Llave pública (misma) | | Supabase Secret `WOMPI_PUBLIC_KEY` |
| Secreto de integridad | `test_integrity_…` | Supabase Secret `WOMPI_INTEGRITY_SECRET` |
| Secreto de eventos | `test_events_…` | Supabase Secret `WOMPI_EVENTS_SECRET` |

### Dónde buscarlas en el panel (prueba en este orden)

1. **Menú lateral → Desarrollo** (desplegable) → **Desarrolladores** o **Programadores**  
   - Ahí suele estar **Activar modo de pruebas** / **Ver modo Sandbox**.  
   - Con modo pruebas **activado** aparecen llaves `pub_test_`, `test_integrity_`, `test_events_`.  
   - Con modo pruebas **desactivado** verás `pub_prod_`, `prod_integrity_`, `prod_events_`.

2. **Mi cuenta** (icono de perfil o nombre del comercio arriba) → **Secretos para integración técnica**  
   - Según la [documentación de Wompi](https://docs.wompi.co/docs/colombia/eventos/), aquí están integridad y eventos.  
   - La llave pública a veces está en la misma pantalla o en **Desarrolladores**.

3. **Recibir pagos** (desplegar el ítem del menú) → busca **Integraciones**, **Checkout en tu web** o **Desarrolladores**.

4. **Transacciones** → en algunas cuentas hay un enlace a configuración técnica / webhooks.

Documentación oficial: [Ambientes y llaves](https://docs.wompi.co/docs/colombia/ambientes-y-llaves/) · [Widget y Checkout Web](https://docs.wompi.co/docs/colombia/widget-checkout-web/).

## Paso 2 — Archivo `.env` local

En la raíz del proyecto (`ELUNA/.env`):

```env
VITE_WOMPI_PUBLIC_KEY=pub_test_COPIA_TU_LLAVE_AQUI
```

Guarda el archivo y **reinicia** `npm run dev` (Vite solo lee `.env` al arrancar).

Verifica:

```bash
node scripts/check-wompi-setup.mjs
```

## Paso 3 — Secrets en Supabase

Dashboard → tu proyecto → **Edge Functions** → **Secrets** → agrega:

```
WOMPI_PUBLIC_KEY = (llave pública)
WOMPI_INTEGRITY_SECRET = (secreto integridad)
WOMPI_EVENTS_SECRET = (secreto eventos)
WOMPI_REDIRECT_BASE = http://localhost:5173
SUPABASE_SERVICE_ROLE_KEY = (Settings → API → clave **secret** `sb_secret_…`, NO la publishable)
```

`SUPABASE_URL` lo inyecta Supabase en las funciones. La publishable (`sb_publishable_…`) es solo para el frontend.

## Paso 4 — Desplegar Edge Functions

En PowerShell, desde la carpeta del proyecto:

```powershell
cd c:\Users\carlos\Documents\carlos\ELUNA
npx supabase login
npx supabase link --project-ref mklpiarretlmlopwwfwu
npx.cmd supabase functions deploy wompi-checkout
npx.cmd supabase functions deploy wompi-webhook
npx.cmd supabase functions deploy wompi-sync-order
```

(Si `link` ya está hecho, omite ese comando.) Detalle de cada función: `supabase/functions/README.md`.

## Paso 5 — URL de eventos en Wompi

Wompi → **Desarrolladores** → **Eventos** → URL:

```
https://mklpiarretlmlopwwfwu.supabase.co/functions/v1/wompi-webhook
```

Activa el evento **transaction.updated** (o todos los de transacción).

## Paso 6 — Probar flujo completo

1. `npm run dev`
2. Agrega producto al carrito → **Checkout**
3. Completa datos → **Continuar al pago** (no “Confirmar” simple: debe decir Continuar si Wompi está activo)
4. Botón **Pagar con Wompi** → pantalla Wompi (sandbox)
5. Paga con método de prueba Wompi:
   - **Nequi sandbox:** `3991111111` (aprobado) o `3992222222` (rechazado)
   - **Tarjeta:** `4242 4242 4242 4242`, vencimiento futuro, CVC 3 dígitos
6. En local Wompi **no** redirige a `localhost` (403 si se fuerza). Vuelve a Eluna con **Ver pedido** o espera el webhook → admin **Actualizar** → **pagado**

## Errores frecuentes

| Mensaje | Solución |
|---------|----------|
| Wompi no configurado | Falta `VITE_WOMPI_PUBLIC_KEY` en `.env` y reiniciar dev |
| Wompi no configurado en Secrets | Paso 3 en Supabase |
| Error al invocar wompi-checkout | Paso 4: deploy de la función |
| 403 al abrir checkout Wompi | No enviar `redirect-url` con localhost; ya lo evita Eluna |
| Pedido sigue pendiente tras pagar | Webhook + `SUPABASE_SERVICE_ROLE_KEY` (`sb_secret_…`) + `WOMPI_EVENTS_SECRET` |
| Número no válido en Sandbox (Nequi) | Usar `3991111111`, no un celular real |
| Email no coincide | Usa el mismo correo del checkout en la URL de pago |

## Producción

Cuando el comercio esté aprobado en Wompi, cambia a llaves `pub_prod_` y secretos `prod_`, y `WOMPI_REDIRECT_BASE=https://tu-dominio.com`.

## No encuentro Desarrolladores

Tu pantalla de **Inicio** (link `checkout.wompi.co/l/VPOS_…` y QR) es la cuenta básica de **links de pago**. Las llaves `pub_test_` son para **integrar pagos en tu propia web** (como Eluna). Si el menú solo muestra *Inicio*, *Recibir pagos*, *Disputas* y *Aprende con Wompi*, prueba esto:

| Acción | Qué hacer |
|--------|-----------|
| Desplegar **Recibir pagos** | Puede ocultar *Desarrollo* / *Integraciones*. |
| Buscar **Desarrollo** | Despliega el menú; entra a **Desarrolladores** o **Programadores**. |
| **Activar modo de pruebas** | En Desarrolladores, botón a la derecha; sin eso no verás `pub_test_`. |
| **Mi cuenta** | Perfil / configuración → **Secretos para integración técnica**. |
| Verificación del comercio | Si el onboarding no está completo, Wompi a veces no muestra integración técnica. Revisa banners o correos de Wompi. |
| Soporte Wompi | Chat (ícono abajo a la derecha en tu captura) o soporte en el panel: pide activar **Checkout Web / integración en sitio propio** y acceso a **llaves de sandbox**. |

**Importante:** El link `VPOS_tSj5Jq` no sustituye las llaves de API; Eluna necesita `pub_test_` + secretos para el checkout embebido en tu tienda.

Cuando encuentres las llaves, continúa con el Paso 2 de esta guía.
