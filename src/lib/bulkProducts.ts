import type { ProductInput } from '@/lib/admin'
import { createProduct } from '@/lib/admin'
import { calculatePricesFromCost } from '@/lib/pricing'
import type { SizeScheme } from '@/lib/sizes'
import type { DispatchMode } from '@/types/database'

export interface BulkProductRow {
  name: string
  description: string
  price: number
  costPrice: number | null
  vendorPrice: number | null
  salePrice: number | null
  stock: number
  categoryId: string
  sizeScheme: SizeScheme
  dispatchMode: DispatchMode
  supplierId: string | null
  isActive: boolean
}

export interface BulkProductResult {
  created: number
  failed: Array<{ line: number; name: string; error: string }>
}

const SIZE_SCHEMES: SizeScheme[] = ['none', 'nino', 'adulto']
const DISPATCH_MODES: DispatchMode[] = ['store', 'supplier']

/**
 * CSV esperado (cabecera):
 * name,description,price,cost_price,vendor_price,sale_price,stock,category_id,size_scheme,dispatch_mode,supplier_id,is_active
 */
export function parseBulkProductsCsv(
  csvText: string,
  defaults: { categoryId: string }
): { rows: BulkProductRow[]; errors: string[] } {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  if (lines.length < 2) {
    return { rows: [], errors: ['El archivo debe tener cabecera y al menos una fila.'] }
  }

  const header = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase())
  const idx = (name: string) => header.indexOf(name)

  const nameI = idx('name')
  const priceI = idx('price')
  if (nameI < 0 || priceI < 0) {
    return {
      rows: [],
      errors: ['La cabecera debe incluir al menos las columnas name y price.'],
    }
  }

  const rows: BulkProductRow[] = []
  const errors: string[] = []

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i])
    const name = (cols[nameI] ?? '').trim()
    const price = Number(String(cols[priceI] ?? '').replace(/[^\d.-]/g, ''))
    if (!name) {
      errors.push(`Línea ${i + 1}: falta name.`)
      continue
    }
    if (!Number.isFinite(price) || price <= 0) {
      errors.push(`Línea ${i + 1} (${name}): price inválido.`)
      continue
    }

    const sizeRaw = (cols[idx('size_scheme')] ?? 'none').trim().toLowerCase() as SizeScheme
    const sizeScheme = SIZE_SCHEMES.includes(sizeRaw) ? sizeRaw : 'none'
    const dispatchRaw = (cols[idx('dispatch_mode')] ?? 'store')
      .trim()
      .toLowerCase() as DispatchMode
    const dispatchMode = DISPATCH_MODES.includes(dispatchRaw) ? dispatchRaw : 'store'
    const categoryId =
      (cols[idx('category_id')] ?? '').trim() || defaults.categoryId
    const activeRaw = (cols[idx('is_active')] ?? 'true').trim().toLowerCase()
    const isActive = !['0', 'false', 'no', 'inactivo'].includes(activeRaw)

    rows.push({
      name,
      description: (cols[idx('description')] ?? '').trim(),
      price,
      costPrice: optionalNumber(cols[idx('cost_price')]),
      vendorPrice: optionalNumber(cols[idx('vendor_price')]),
      salePrice: optionalNumber(cols[idx('sale_price')]),
      stock: Math.max(0, Math.floor(optionalNumber(cols[idx('stock')]) ?? 0)),
      categoryId,
      sizeScheme,
      dispatchMode,
      supplierId: (cols[idx('supplier_id')] ?? '').trim() || null,
      isActive,
    })
  }

  return { rows, errors }
}

export async function importBulkProducts(
  rows: BulkProductRow[]
): Promise<BulkProductResult> {
  let created = 0
  const failed: BulkProductResult['failed'] = []

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const calculated =
      row.costPrice != null && row.costPrice > 0
        ? calculatePricesFromCost(row.costPrice)
        : null
    const input: ProductInput = {
      name: row.name,
      description: row.description,
      price: calculated?.publicPrice ?? row.price,
      costPrice: row.costPrice,
      vendorPrice: calculated?.vendorPrice ?? row.vendorPrice,
      salePrice: row.salePrice,
      stock: row.stock,
      categoryId: row.categoryId,
      isActive: row.isActive,
      sizeScheme: row.sizeScheme,
      dispatchMode: row.dispatchMode,
      supplierId: row.dispatchMode === 'supplier' ? row.supplierId : null,
      useColors: false,
      colorOptions: [],
      variants: [],
    }
    try {
      await createProduct(input)
      created += 1
    } catch (err) {
      failed.push({
        line: i + 2,
        name: row.name,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  return { created, failed }
}

export const BULK_PRODUCTS_TEMPLATE = `name,description,price,cost_price,vendor_price,sale_price,stock,category_id,size_scheme,dispatch_mode,supplier_id,is_active
Pijama Luna,"Suave algodón",89900,45000,65000,,10,,none,store,,true
`

function optionalNumber(raw: string | undefined): number | null {
  if (raw == null || String(raw).trim() === '') return null
  const n = Number(String(raw).replace(/[^\d.-]/g, ''))
  return Number.isFinite(n) ? n : null
}

function splitCsvLine(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"'
        i += 1
      } else {
        inQuotes = !inQuotes
      }
      continue
    }
    if (ch === ',' && !inQuotes) {
      out.push(cur)
      cur = ''
      continue
    }
    cur += ch
  }
  out.push(cur)
  return out
}
