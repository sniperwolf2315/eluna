# Documentación Eluna

Índice de toda la documentación del proyecto.

## Empezar aquí

| Documento | Para quién | Contenido |
|-----------|------------|-----------|
| **[DOCUMENTACION_PROYECTO.md](./DOCUMENTACION_PROYECTO.md)** | Todo el equipo | Visión general, arquitectura, rutas, BD, pagos, admin, despliegue |
| **[ADAPTACION_ERP_INVENTARIO.md](./ADAPTACION_ERP_INVENTARIO.md)** | Producto / desarrollo | Cómo se adapta el ERP de inventario/ventas/crédito/contabilidad a Eluna |
| **[../README.md](../README.md)** | Desarrollo | Instalación rápida, scripts, ramas Git |

## Entornos y despliegue

| Documento | Contenido |
|-----------|-----------|
| [ENTORNOS.md](./ENTORNOS.md) | Supabase DEV vs PROD, variables, URLs |
| [DEPLOY_Y_MIGRACIONES.md](./DEPLOY_Y_MIGRACIONES.md) | Checklist deploy, migraciones SQL, estado PROD/DEV |
| [DEPLOY_CLOUDFLARE.md](./DEPLOY_CLOUDFLARE.md) | Cloudflare Pages paso a paso |
| [PRODUCCION_Y_CATALOGO_TIENDAS.txt](./PRODUCCION_Y_CATALOGO_TIENDAS.txt) | Checklist producción y réplica de tienda |

## Pagos (Wompi)

| Documento | Contenido |
|-----------|-----------|
| [PAGOS_WOMPI.md](./PAGOS_WOMPI.md) | Configuración, webhook, sandbox |
| [WOMPI_PASO_A_PASO.md](./WOMPI_PASO_A_PASO.md) | Guía detallada |
| [PAGOS_Y_ENVIOS_COLOMBIA.md](./PAGOS_Y_ENVIOS_COLOMBIA.md) | Contexto Colombia + envíos |

## Base de datos y backend

| Documento | Contenido |
|-----------|-----------|
| [../supabase/README.md](../supabase/README.md) | SQL, migraciones, orden de ejecución |
| [../supabase/functions/README.md](../supabase/functions/README.md) | Edge Functions, secrets, deploy |

## Correos y otros

| Documento | Contenido |
|-----------|-----------|
| [CORREOS_RESEND_Y_DOMINIO.txt](./CORREOS_RESEND_Y_DOMINIO.txt) | Resend, dominio, DNS |
| [AUDITORIA_ESTADO_PROYECTO.txt](./AUDITORIA_ESTADO_PROYECTO.txt) | Histórico de estado del proyecto |

## Comandos útiles

```bash
npm run dev              # Tienda local
npm run build            # Build producción
npm run verify:db        # Conexión Supabase
npm run health:db        # Salud BD + RPC
npm run check:wompi      # Config Wompi
```
