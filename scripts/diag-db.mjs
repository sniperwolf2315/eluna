import { readFileSync, existsSync } from 'fs'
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

const base = vars.VITE_SUPABASE_URL.replace(/\/$/, '')
const key = vars.VITE_SUPABASE_ANON_KEY
const headers = { apikey: key, Authorization: `Bearer ${key}` }

async function q(label, path) {
  const res = await fetch(`${base}/rest/v1/${path}`, { headers })
  const text = await res.text()
  console.log(`\n${label}: ${res.status}`)
  console.log(text.slice(0, 500))
}

await q('products basic', 'products?select=id,name&is_active=eq.true&limit=1')
await q('products + variants', 'products?select=id,product_variants(id)&is_active=eq.true&limit=1')
await q('products fallback', 'products?select=id,name,product_images(url),categories(name)&is_active=eq.true&limit=1')
await q('products + size_scheme', 'products?select=id,size_scheme&is_active=eq.true&limit=1')
await q('suppliers', 'suppliers?select=id,name&limit=1')
