/**
 * Prueba técnica (sin navegador):
 * - crea un pedido mínimo en Supabase
 * - invoca la Edge Function `wompi-checkout`
 *
 * Uso:
 *   node scripts/test-wompi-checkout.mjs
 */
import { existsSync, readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { createClient } from '@supabase/supabase-js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const envPath = resolve(root, '.env')

function loadEnvFile() {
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

const env = loadEnvFile()
const supabaseUrl = env.VITE_SUPABASE_URL
const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('Falta VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY en .env')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, supabaseAnonKey)

function randEmail() {
  const ts = Date.now()
  return `test+${ts}@eluna.local`
}

async function main() {
  console.log('=== Test Wompi Checkout (Eluna) ===')

  // 1) conseguir un producto
  const { data: products, error: pErr } = await supabase
    .from('products')
    .select('id, name, price')
    .eq('is_active', true)
    .limit(1)

  if (pErr) throw pErr
  const product = products?.[0]
  if (!product) {
    throw new Error(
      'No hay productos activos. Crea al menos 1 producto en Admin para poder probar.'
    )
  }

  const email = randEmail()
  const subtotal = Number(product.price ?? 10000)
  const shippingCost = 0
  const total = subtotal + shippingCost
  const orderId = crypto.randomUUID()

  // 2) crear orden pendiente
  const { error: oErr } = await supabase
    .from('orders')
    .insert({
      id: orderId,
      user_id: null,
      status: 'pendiente',
      customer_name: 'Prueba Wompi',
      customer_email: email,
      customer_phone: null,
      shipping_address: 'Calle 1 # 2-3',
      shipping_department: 'Cundinamarca',
      shipping_municipality: 'Facatativá',
      shipping_city: 'Facatativá',
      shipping_notes: null,
      subtotal,
      shipping_cost: shippingCost,
      shipping_carrier: 'inter_rapidisimo',
      total,
    })

  if (oErr) throw oErr
  console.log('✅ Order creado:', orderId)

  // 3) insertar 1 línea de orden
  const { error: oiErr } = await supabase.from('order_items').insert({
    order_id: orderId,
    product_id: product.id,
    variant_id: null,
    size_label: null,
    product_name: String(product.name ?? 'Producto'),
    unit_price: subtotal,
    quantity: 1,
    line_total: subtotal,
  })
  if (oiErr) throw oiErr
  console.log('✅ Order items insertado')

  // 4) invocar edge function wompi-checkout
  const { data, error } = await supabase.functions.invoke('wompi-checkout', {
    body: { orderId, customerEmail: email },
  })

  if (error) {
    console.error('❌ Error invocando wompi-checkout:', error)
    console.error(
      'Si ves 404/FunctionsHttpError, falta deploy; si ves "Wompi no configurado en Secrets", faltan secrets.'
    )
    process.exit(1)
  }

  if (data?.error) {
    console.error('❌ wompi-checkout devolvió error:', data.error)
    process.exit(1)
  }

  const keys = [
    'publicKey',
    'currency',
    'amountInCents',
    'reference',
    'integritySignature',
    'redirectUrl',
    'customerEmail',
  ]
  const missing = keys.filter((k) => !(k in (data ?? {})))
  if (missing.length) {
    console.error('❌ Respuesta incompleta. Faltan campos:', missing.join(', '))
    console.log('Respuesta:', data)
    process.exit(1)
  }

  console.log('✅ wompi-checkout OK')
  console.log('reference:', data.reference)
  console.log('redirectUrl:', data.redirectUrl)
  console.log('amountInCents:', data.amountInCents)
  console.log('integritySignature length:', data.integritySignature?.length ?? 0)
  if (!data.integritySignature || data.integritySignature.length < 32) {
    console.error('❌ Falta firma — revisa WOMPI_INTEGRITY_SECRET en Supabase')
    process.exit(1)
  }
  console.log('')
  console.log('Para probar en navegador, abre el pedido:')
  console.log(`${supabaseUrl.replace('.supabase.co', '')} (ignorar)`)
  console.log(`http://localhost:5173/pedido/${orderId}/pagar?email=${encodeURIComponent(email)}`)
}

main().catch((e) => {
  console.error('Fallo test:', e?.message ?? e)
  process.exit(1)
})

