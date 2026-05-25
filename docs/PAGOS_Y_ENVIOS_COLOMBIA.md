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

## Inter Rapidísimo — cálculo de envíos

### Hoy en Eluna (estimado)

El archivo `src/lib/shipping.ts` calcula un **envío estimado** según ciudad y cantidad de productos:

- Ciudades principales: desde ~$12.000 COP
- Resto del país: ~$18.000 COP
- Zonas remotas: ~$25.000 COP
- Pedidos mayores a $250.000: envío gratis (configurable en código)

Esto es una **referencia** para el checkout, no sustituye la cotización oficial.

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
