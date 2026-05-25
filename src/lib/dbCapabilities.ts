import { supabase } from '@/lib/supabase'

export type DbCapabilities = {
  productVariants: boolean
  sizeScheme: boolean
  suppliers: boolean
}

let cached: DbCapabilities | null = null

/** Detecta qué migraciones SQL ya están aplicadas en Supabase */
export async function getDbCapabilities(): Promise<DbCapabilities> {
  if (cached) return cached

  const caps: DbCapabilities = {
    productVariants: false,
    sizeScheme: false,
    suppliers: false,
  }

  const { error: variantError } = await supabase
    .from('products')
    .select('id, product_variants(id)')
    .eq('is_active', true)
    .limit(1)

  caps.productVariants = !variantError

  const { error: schemeError } = await supabase
    .from('products')
    .select('id, size_scheme')
    .limit(1)

  caps.sizeScheme = !schemeError

  const { error: supplierError } = await supabase.from('suppliers').select('id').limit(1)

  caps.suppliers = !supplierError

  cached = caps
  return caps
}

export function clearDbCapabilitiesCache() {
  cached = null
}
