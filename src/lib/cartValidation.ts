import { supabase } from '@/lib/supabase'
import type { CartItem, DispatchMode } from '@/types/database'

type ProductRow = {
  id: string
  name: string
  price: number
  stock: number
  dispatch_mode: DispatchMode
  product_variants?: {
    id: string
    size_label: string
    color_label: string
    stock: number
  }[]
}

export interface CartValidationResult {
  valid: CartItem[]
  removedNames: string[]
}

/** Quita líneas cuyo producto/variante ya no existe (p. ej. tras reset de la DB). */
export async function validateCartAgainstCatalog(
  items: CartItem[]
): Promise<CartValidationResult> {
  if (items.length === 0) {
    return { valid: [], removedNames: [] }
  }

  const productIds = [...new Set(items.map((i) => i.productId))]

  const { data, error } = await supabase
    .from('products')
    .select(
      'id, name, price, stock, dispatch_mode, listed_in_store, product_variants ( id, size_label, color_label, stock )'
    )
    .in('id', productIds)
    .eq('is_active', true)
    .eq('listed_in_store', true)

  let rows = data
  if (error && /listed_in_store/i.test(error.message)) {
    const retry = await supabase
      .from('products')
      .select(
        'id, name, price, stock, dispatch_mode, listed_in_store, product_variants ( id, size_label, color_label, stock )'
      )
      .in('id', productIds)
      .eq('is_active', true)
    if (retry.error) {
      const base = await supabase
        .from('products')
        .select(
          'id, name, price, stock, dispatch_mode, product_variants ( id, size_label, color_label, stock )'
        )
        .in('id', productIds)
        .eq('is_active', true)
      if (base.error) throw base.error
      rows = base.data
    } else {
      rows = retry.data
    }
  } else if (error) {
    throw error
  }

  const byId = new Map(
    (rows ?? [])
      .filter((p) => (p as ProductRow & { listed_in_store?: boolean }).listed_in_store !== false)
      .map((p) => [p.id, p as ProductRow])
  )
  const valid: CartItem[] = []
  const removedNames: string[] = []

  for (const item of items) {
    const product = byId.get(item.productId)
    if (!product) {
      removedNames.push(item.name)
      continue
    }

    if (item.variantId) {
      const variant = product.product_variants?.find((v) => v.id === item.variantId)
      if (!variant) {
        removedNames.push(item.name)
        continue
      }
      const stock = variant.stock
      valid.push({
        ...item,
        name: product.name,
        price: Number(product.price),
        stock,
        sizeLabel: variant.size_label || null,
        colorLabel: variant.color_label || null,
        dispatchMode: product.dispatch_mode ?? item.dispatchMode,
        quantity: Math.min(item.quantity, stock),
      })
      continue
    }

    const stock = product.stock
    valid.push({
      ...item,
      name: product.name,
      price: Number(product.price),
      stock,
      dispatchMode: product.dispatch_mode ?? item.dispatchMode,
      quantity: Math.min(item.quantity, stock),
    })
  }

  return { valid, removedNames }
}
