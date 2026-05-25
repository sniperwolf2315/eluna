/**
 * Descarga municipios de Colombia y genera src/data/colombia-divipola.json
 * Fuente: https://github.com/marcovega/colombia-json (Wikipedia/DANE)
 * Uso: node scripts/fetch-colombia-locations.mjs
 */
import { writeFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const url =
  'https://raw.githubusercontent.com/marcovega/colombia-json/master/colombia.min.json'

const res = await fetch(url)
if (!res.ok) throw new Error(`HTTP ${res.status}`)

const raw = await res.json()

const departments = raw
  .map((d) => ({
    name: String(d.departamento).trim(),
    municipalities: [...new Set(d.ciudades.map((c) => String(c).trim()))].sort((a, b) =>
      a.localeCompare(b, 'es')
    ),
  }))
  .sort((a, b) => a.name.localeCompare(b.name, 'es'))

const outPath = resolve(root, 'src/data/colombia-divipola.json')
writeFileSync(outPath, JSON.stringify(departments, null, 0), 'utf8')

const total = departments.reduce((n, d) => n + d.municipalities.length, 0)
console.log(`✅ ${departments.length} departamentos, ${total} municipios → ${outPath}`)
