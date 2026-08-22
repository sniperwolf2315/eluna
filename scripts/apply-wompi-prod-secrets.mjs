/**
 * Aplica secrets Wompi de PRODUCCIÓN a Supabase PROD.
 * 1. Copia .env.wompi.prod.example → .env.wompi.prod
 * 2. Pega llaves pub_prod_ / prod_integrity_ / prod_events_ (sin comillas)
 * 3. node scripts/apply-wompi-prod-secrets.mjs
 *
 * No imprime valores de secretos.
 */
import { readFileSync, existsSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { spawnSync } from 'child_process'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const envPath = resolve(root, '.env.wompi.prod')
const PROJECT_REF = 'mklpiarretlmlopwwfwu'

function loadEnv(path) {
  const vars = {}
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const i = t.indexOf('=')
    if (i === -1) continue
    vars[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^['"]|['"]$/g, '')
  }
  return vars
}

if (!existsSync(envPath)) {
  console.error('❌ Falta .env.wompi.prod')
  console.error('   Copia .env.wompi.prod.example → .env.wompi.prod y pega tus llaves de producción.')
  process.exit(1)
}

const env = loadEnv(envPath)
const required = [
  'WOMPI_PUBLIC_KEY',
  'WOMPI_INTEGRITY_SECRET',
  'WOMPI_EVENTS_SECRET',
  'WOMPI_REDIRECT_BASE',
]

for (const k of required) {
  if (!env[k] || env[k].includes('REEMPLAZAR')) {
    console.error(`❌ ${k} vacío o sin reemplazar en .env.wompi.prod`)
    process.exit(1)
  }
}

if (!env.WOMPI_PUBLIC_KEY.startsWith('pub_prod_')) {
  console.error('❌ WOMPI_PUBLIC_KEY debe empezar por pub_prod_ (producción)')
  process.exit(1)
}
if (!env.WOMPI_INTEGRITY_SECRET.startsWith('prod_integrity_')) {
  console.error('❌ WOMPI_INTEGRITY_SECRET debe empezar por prod_integrity_')
  process.exit(1)
}
if (!env.WOMPI_EVENTS_SECRET.startsWith('prod_events_')) {
  console.error('❌ WOMPI_EVENTS_SECRET debe empezar por prod_events_')
  process.exit(1)
}

console.log('=== Aplicar secrets Wompi PROD ===')
console.log(`Proyecto: ${PROJECT_REF}`)
console.log('Llave pública: pub_prod_… (ok)')
console.log('Integridad: prod_integrity_… (ok)')
console.log('Eventos: prod_events_… (ok)')
console.log(`Redirect: ${env.WOMPI_REDIRECT_BASE}`)

const args = [
  'supabase',
  'secrets',
  'set',
  `WOMPI_PUBLIC_KEY=${env.WOMPI_PUBLIC_KEY}`,
  `WOMPI_INTEGRITY_SECRET=${env.WOMPI_INTEGRITY_SECRET}`,
  `WOMPI_EVENTS_SECRET=${env.WOMPI_EVENTS_SECRET}`,
  `WOMPI_REDIRECT_BASE=${env.WOMPI_REDIRECT_BASE}`,
  '--project-ref',
  PROJECT_REF,
]

const result = spawnSync('npx', args, {
  cwd: root,
  stdio: 'inherit',
  shell: true,
})

if (result.status !== 0) {
  console.error('❌ Falló supabase secrets set')
  process.exit(result.status ?? 1)
}

console.log('\n✅ Secrets aplicados en Supabase PROD.')
console.log('\nSiguiente:')
console.log('1. Panel Wompi → Eventos → URL:')
console.log(`   https://${PROJECT_REF}.supabase.co/functions/v1/wompi-webhook`)
console.log('2. Cloudflare Pages → Production → VITE_WOMPI_PUBLIC_KEY = pub_prod_…')
console.log('3. Redeploy en Cloudflare Pages')
console.log('4. Pedido de prueba en https://eluna-7y4.pages.dev')
