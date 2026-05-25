/**
 * Verifica conexión a Supabase (lee .env con prefijo VITE_)
 * Uso: node scripts/verify-supabase.mjs
 */
import { readFileSync, existsSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const envPath = resolve(root, '.env')

function loadEnv() {
  if (!existsSync(envPath)) {
    console.error('❌ No existe .env — copia .env.example y completa VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY')
    process.exit(1)
  }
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

const { VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY } = loadEnv()

if (!VITE_SUPABASE_URL || !VITE_SUPABASE_ANON_KEY || VITE_SUPABASE_URL.includes('TU_REF')) {
  console.error('❌ Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en .env')
  process.exit(1)
}

const url = `${VITE_SUPABASE_URL.replace(/\/$/, '')}/rest/v1/products?select=id,name,slug&is_active=eq.true&limit=3`

const res = await fetch(url, {
  headers: {
    apikey: VITE_SUPABASE_ANON_KEY,
    Authorization: `Bearer ${VITE_SUPABASE_ANON_KEY}`,
  },
})

if (!res.ok) {
  console.error('❌ Error HTTP', res.status, await res.text())
  process.exit(1)
}

const products = await res.json()
console.log('✅ Eluna conectado a Supabase')
console.log(`   URL: ${VITE_SUPABASE_URL}`)
console.log(`   Productos activos: ${products.length}`)
products.forEach((p) => console.log(`   - ${p.name} (${p.slug})`))
