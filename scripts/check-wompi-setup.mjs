/**
 * Verifica configuración Wompi (sin mostrar secretos).
 * Uso: node scripts/check-wompi-setup.mjs
 */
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

const env = loadEnv()
const pubKey = env.VITE_WOMPI_PUBLIC_KEY ?? ''
const supabaseUrl = env.VITE_SUPABASE_URL ?? ''
const ref = supabaseUrl.match(/https:\/\/([^.]+)\.supabase\.co/)?.[1]

console.log('=== Verificación Wompi + Eluna ===\n')

let ok = true

if (!existsSync(envPath)) {
  console.log('❌ No existe .env — copia .env.example')
  ok = false
} else if (!pubKey || pubKey.includes('xxx') || pubKey.length < 20) {
  console.log('❌ VITE_WOMPI_PUBLIC_KEY vacía o placeholder en .env')
  console.log('   Wompi → Desarrolladores → Llaves → Llave pública (pub_test_...)')
  ok = false
} else if (!pubKey.startsWith('pub_test_') && !pubKey.startsWith('pub_prod_')) {
  console.log('⚠️  La llave pública no empieza por pub_test_ o pub_prod_')
} else {
  console.log(`✅ VITE_WOMPI_PUBLIC_KEY configurada (${pubKey.startsWith('pub_test_') ? 'sandbox' : 'producción'})`)
}

if (!supabaseUrl) {
  console.log('❌ Falta VITE_SUPABASE_URL en .env')
  ok = false
} else {
  console.log(`✅ Supabase URL: ${supabaseUrl}`)
}

if (ref) {
  console.log('\n--- Copiar en panel Wompi (Eventos) ---')
  console.log(`https://${ref}.supabase.co/functions/v1/wompi-webhook`)
  console.log('\n--- Secrets en Supabase (Edge Functions) ---')
  console.log('WOMPI_PUBLIC_KEY          = misma llave pública')
  console.log('WOMPI_INTEGRITY_SECRET    = Secreto de integridad (Wompi)')
  console.log('WOMPI_EVENTS_SECRET       = Secreto de eventos (Wompi)')
  console.log('WOMPI_REDIRECT_BASE       = http://localhost:5173')
  console.log('SUPABASE_SERVICE_ROLE_KEY = service_role (Settings → API)')
  console.log('\n--- Desplegar funciones ---')
  console.log('npx supabase login')
  console.log(`npx supabase link --project-ref ${ref}`)
  console.log('npx supabase functions deploy wompi-checkout')
  console.log('npx supabase functions deploy wompi-webhook')
  console.log('npx supabase functions deploy wompi-sync-order')
}

console.log('\n--- Probar en local ---')
console.log('npm run dev → checkout → Continuar al pago → Pagar con Wompi')

process.exit(ok ? 0 : 1)
