/**
 * Migraciones ya aplicadas en producción (main / eluna).
 * Ejecutar más adelante solo en eluna-dev, cuando el proyecto esté activo.
 *
 *   node supabase/apply-eluna-dev-later.mjs
 *
 * No apunta a producción. Si el proyecto sigue pausado, reactívalo antes en el dashboard.
 */
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DEV_REF = 'npqutmlvgyuqjcyhdotu'
const files = [
  '20260730140000_fix_admin_vendor_id_resolution.sql',
  '20260822160000_erp_foundation.sql',
  '20260822180000_inventory_external_location.sql',
  '20260822180100_accounting_kpis_inventory_ops.sql',
  '20260822180200_cash_movements.sql',
  '20260822210000_admin_dashboard.sql',
  '20260822220000_mail_smtp_settings.sql',
  '20260822230000_dashboard_margins_cash.sql',
  '20260822240000_warehouse_stock.sql',
  '20260822241000_vendor_origin_warehouse.sql',
  '20260822250000_warehouse_vendor_catalog.sql',
  '20260822251000_vendor_specific_warehouse.sql',
  '20260822252000_vendor_catalog_suggested_price.sql',
  '20260824120000_inventory_valuation.sql',
  '20260824133000_fix_missing_warehouse_stock.sql',
  '20260824140000_apply_warehouse_stock_delta.sql',
  '20260825120000_product_listed_in_store.sql',
  '20261010150000_manual_invoice_fields.sql',
  '20261010170000_invoice_consecutive.sql',
  '20261013120000_vendors_phone_for_admin.sql',
]

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), 'migrations')

for (const file of files) {
  const path = join(migrationsDir, file)
  console.log(`\n→ ${file}`)
  const result = spawnSync(
    'npx',
    [
      'supabase',
      'db',
      'query',
      '--linked',
      '--project-ref',
      DEV_REF,
      '--file',
      path,
    ],
    { stdio: 'inherit', shell: true }
  )
  if (result.status !== 0) {
    console.error(`Se detuvo en ${file}`)
    process.exit(result.status ?? 1)
  }
}

console.log('\nListo en eluna-dev.')
