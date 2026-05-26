/**
 * Marca un pedido como pagado consultando Wompi (cuando el webhook no llegó).
 *
 * Uso:
 *   node scripts/sync-wompi-order.mjs PEDIDO_ID EMAIL ID_TRANSACCION_WOMPI
 *
 * El ID de transacción aparece en el comprobante Wompi o en la URL de retorno (?id=...).
 */
import { createClient } from '@supabase/supabase-js'
import { readFileSync, existsSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const envPath = resolve(root, '.env')

function loadEnv() {
  if (!existsSync(envPath)) return {}
  const vars = {}
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const i = t.indexOf('=')
    if (i === -1) continue
    vars[t.slice(0, i).trim()] = t.slice(i + 1).trim()
  }
  return vars
}

const [orderId, email, wompiTransactionId] = process.argv.slice(2)
if (!orderId || !email || !wompiTransactionId) {
  console.error(
    'Uso: node scripts/sync-wompi-order.mjs PEDIDO_ID EMAIL ID_TRANSACCION_WOMPI'
  )
  process.exit(1)
}

const env = loadEnv()
const url = env.VITE_SUPABASE_URL
const anon = env.VITE_SUPABASE_ANON_KEY
if (!url || !anon) {
  console.error('Falta VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY en .env')
  process.exit(1)
}

const supabase = createClient(url, anon)
const { data, error } = await supabase.functions.invoke('wompi-sync-order', {
  body: { orderId, customerEmail: email, wompiTransactionId },
})

if (error) {
  console.error('Error:', error.message)
  process.exit(1)
}

console.log(data)
if (data?.error) process.exit(1)
if (data?.updated) console.log('✅ Pedido marcado como pagado')
else if (data?.alreadyPaid) console.log('ℹ️ El pedido ya estaba pagado')
else console.log('⚠️ Sin cambios — estado Wompi:', data?.status ?? data?.message)
