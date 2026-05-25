/**
 * Verifica que Supabase tenga todo lo que la app Eluna necesita.
 * Uso: node scripts/health-check.mjs
 */
import { readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const envPath = resolve(root, '.env')
const vars = {}
for (const line of readFileSync(envPath, 'utf8').split('\n')) {
  const t = line.trim()
  if (!t || t.startsWith('#')) continue
  const i = t.indexOf('=')
  if (i === -1) continue
  vars[t.slice(0, i).trim()] = t.slice(i + 1).trim()
}

const base = vars.VITE_SUPABASE_URL?.replace(/\/$/, '')
const key = vars.VITE_SUPABASE_ANON_KEY
if (!base || !key) {
  console.error('❌ Falta .env con VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY')
  process.exit(1)
}

const headers = {
  apikey: key,
  Authorization: `Bearer ${key}`,
  'Content-Type': 'application/json',
}

async function rest(path, opts = {}) {
  const res = await fetch(`${base}/rest/v1/${path}`, { headers, ...opts })
  const text = await res.text()
  let body
  try {
    body = JSON.parse(text)
  } catch {
    body = text
  }
  return { status: res.status, body, ok: res.ok }
}

const checks = []
function pass(name) {
  checks.push({ name, ok: true })
  console.log(`✅ ${name}`)
}
function fail(name, detail) {
  checks.push({ name, ok: false, detail })
  console.log(`❌ ${name}`)
  if (detail) console.log(`   ${detail}`)
}

console.log('Eluna — health check Supabase')
console.log(`URL: ${base}\n`)

// Catálogo público
let r = await rest('categories?select=id,name,slug&limit=5')
r.ok ? pass('categories (lectura)') : fail('categories (lectura)', JSON.stringify(r.body))

r = await rest(
  'products?select=id,name,slug,price,size_scheme,dispatch_mode,supplier_id,product_images(url),product_variants(id,size_label,stock),categories(name)&is_active=eq.true&limit=3'
)
r.ok ? pass('products catálogo completo') : fail('products catálogo completo', JSON.stringify(r.body))

r = await rest('suppliers?select=id,name,city,is_active&limit=3')
r.ok ? pass('suppliers') : fail('suppliers', JSON.stringify(r.body))

// Pedidos (columnas vía select vacío)
r = await rest('orders?select=id,shipping_department,shipping_municipality,shipping_city,shipping_cost,shipping_carrier&limit=0')
if (r.ok) pass('orders (columnas envío)')
else fail('orders (columnas envío)', JSON.stringify(r.body))

r = await rest('order_items?select=id,variant_id,size_label&limit=0')
if (r.ok) pass('order_items (tallas)')
else fail('order_items (tallas)', JSON.stringify(r.body))

// RPC pedido cliente
r = await rest('rpc/get_order_for_customer', {
  method: 'POST',
  body: JSON.stringify({
    p_order_id: '00000000-0000-0000-0000-000000000000',
    p_email: 'test@test.com',
  }),
})
if (r.status === 200 || (Array.isArray(r.body) && r.body.length === 0)) {
  pass('RPC get_order_for_customer')
} else if (r.body?.code === 'PGRST202') {
  fail('RPC get_order_for_customer', 'Función no existe')
} else {
  pass('RPC get_order_for_customer (responde)')
}

r = await rest('rpc/get_order_items_for_customer', {
  method: 'POST',
  body: JSON.stringify({
    p_order_id: '00000000-0000-0000-0000-000000000000',
    p_email: 'test@test.com',
  }),
})
if (r.status === 200 || (Array.isArray(r.body) && r.body.length === 0)) {
  pass('RPC get_order_items_for_customer')
} else if (r.body?.code === 'PGRST202') {
  fail('RPC get_order_items_for_customer', 'Función no existe')
} else {
  pass('RPC get_order_items_for_customer (responde)')
}

// Storage bucket (listar objetos)
const storageRes = await fetch(`${base}/storage/v1/object/list/product-images`, {
  method: 'POST',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify({ prefix: '', limit: 1 }),
})
if (storageRes.ok) pass('bucket product-images (acceso)')
else fail('bucket product-images', `HTTP ${storageRes.status} — créalo en Dashboard si falta`)

// Checkout: insert pedido de prueba (anon)
const testOrder = {
  status: 'pendiente',
  customer_name: 'Health Check',
  customer_email: 'health-check@eluna.local',
  shipping_address: 'Test 1',
  shipping_department: 'Cundinamarca',
  shipping_municipality: 'Bogotá',
  shipping_city: 'Bogotá',
  subtotal: 1000,
  shipping_cost: 0,
  total: 1000,
}
const insertRes = await fetch(`${base}/rest/v1/orders`, {
  method: 'POST',
  headers: { ...headers, Prefer: 'return=representation' },
  body: JSON.stringify(testOrder),
})
if (insertRes.ok) {
  const rows = await insertRes.json()
  const id = rows[0]?.id
  pass('checkout insert pedido (anon)')
  if (id) {
    await fetch(`${base}/rest/v1/orders?id=eq.${id}`, { method: 'DELETE', headers })
  }
} else {
  fail(
    'checkout insert pedido (anon)',
    `${insertRes.status} ${JSON.stringify(await insertRes.json())} — ejecuta normalize-db.sql`
  )
}

const failed = checks.filter((c) => !c.ok)
console.log('\n---')
if (failed.length === 0) {
  console.log(`✅ ${checks.length}/${checks.length} comprobaciones OK`)
  process.exit(0)
} else {
  console.log(`⚠️  ${failed.length} fallo(s). Ejecuta supabase/normalize-db.sql`)
  failed.forEach((f) => console.log(`   - ${f.name}: ${f.detail ?? ''}`))
  process.exit(1)
}
