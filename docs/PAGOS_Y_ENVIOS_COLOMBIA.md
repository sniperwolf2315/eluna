# Pagos y envíos — Colombia (Eluna)

## Pasarelas de pago (más económicas para empezar)

| Pasarela | Costo fijo mensual | Comisión aprox. | Notas |
|----------|-------------------|-----------------|--------|
| **Wompi** (Bancolombia) | $0 | ~2,65% + $700 COP + IVA por transacción | Muy usada en Colombia, buena documentación |
| **Mercado Pago** | $0 | ~3,49% + IVA (varía por medio) | Fácil integración, wallet Mercado Libre |
| **ePayco** | $0 en plan básico | ~2,99% + IVA + fijo pequeño | Empresa colombiana |
| **PayU** | Negociable | Variable | Más orientada a volumen medio-alto |

**Recomendación para Eluna al inicio:** **Wompi** o **Mercado Pago**, porque no cobran mensualidad y solo pagas por venta exitosa. Wompi suele ser la opción más económica si tus clientes pagan con PSE o tarjetas locales.

Documentación Wompi: https://docs.wompi.co/

**Integración en Eluna:** guía paso a paso en [PAGOS_WOMPI.md](./PAGOS_WOMPI.md).

## Inter Rapidísimo — cálculo de envíos

### Origen de la tienda

**Facatativá, Cundinamarca** (tienda física Eluna). Las tarifas locales son más bajas en:

- Facatativá y alrededores
- Sabana Centro (Bogotá, Soacha, Chía, Mosquera, etc.)
- Resto de Cundinamarca
- Ciudades principales y nacional

Lógica en `src/lib/shipping.ts`.

### Hoy en Eluna (estimado local)

| Zona desde Facatativá | Desde (referencia) |
|----------------------|-------------------|
| Facatativá (local) | ~$7.500 |
| Sabana / Bogotá | ~$9.500 |
| Cundinamarca cercana | ~$11.000 |
| Ciudad principal | ~$14.000 |
| Resto del país | ~$18.500 |
| Pedidos > $250.000 | Gratis |

### API Inter Rapidísimo (Skydropx)

1. Cuenta en [Skydropx](https://www.skydropx.com.co/) y activar Inter Rapidísimo
2. Registrar dirección de origen en **Facatativá** → obtener `template_id` (validación ~2 días hábiles)
3. Desplegar Edge Function:

```bash
supabase functions deploy interrapidisimo-quote --project-ref TU_REF
supabase secrets set SKYDROPX_API_KEY=xxx INTER_RAPIDISIMO_TEMPLATE_ID=xxx
```

4. En `.env`: `VITE_USE_SHIPPING_API=true`

### Cotización real con API

Inter Rapidísimo ofrece soluciones para empresas con API de cotización y guías. Necesitas:

1. Cuenta empresarial con Inter Rapidísimo
2. Credenciales API (solicitar a tu asesor comercial)
3. Backend (Supabase Edge Function o servidor) que llame la API — **no** desde el navegador, para no exponer secretos

Flujo recomendado a futuro:

```
Checkout (ciudad, peso) → Edge Function → API Inter Rapidísimo → precio real → guardar en pedido
```

Contacto soluciones empresariales: https://www.interrapidisimo.com/soluciones-empresariales/

## SQL pendiente en tu proyecto

Si tu base ya existía antes de envíos, ejecuta en Supabase:

`supabase/add-shipping.sql`
