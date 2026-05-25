import { supabase } from '@/lib/supabase'
import type { Product } from '@/types/database'

const productSelect = `
  *,
  product_images ( id, url, alt_text, sort_order, is_primary ),
  categories ( id, name, slug )
`

export async function fetchActiveProducts(categorySlug?: string | null): Promise<Product[]> {
  let query = supabase
    .from('products')
    .select(productSelect)
    .eq('is_active', true)
    .order('created_at', { ascending: false })

  if (categorySlug) {
    const { data: cat, error: catError } = await supabase
      .from('categories')
      .select('id')
      .eq('slug', categorySlug)
      .maybeSingle()

    if (catError) throw catError
    if (!cat) return []
    query = query.eq('category_id', cat.id)
  }

  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as Product[]
}

export async function fetchProductBySlug(slug: string): Promise<Product | null> {
  const { data, error } = await supabase
    .from('products')
    .select(productSelect)
    .eq('slug', slug)
    .eq('is_active', true)
    .maybeSingle()

  if (error) throw error
  return data as Product | null
}

export function getPrimaryImage(product: Product): string | null {
  const images = product.product_images ?? []
  const primary = images.find((i) => i.is_primary) ?? images[0]
  return primary?.url ?? null
}
