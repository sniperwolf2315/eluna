import { fetchCategories, getCategoryTreeIds, findCategoryBySlug } from '@/lib/categories'
import { supabase } from '@/lib/supabase'
import { isProductOnSale } from '@/lib/pricing'
import { productUsesColors, variantOptionLabel } from '@/lib/variants'
import type { ProductSort } from '@/types/catalog'
import type { Category, Product, ProductImage } from '@/types/database'

/** Slug virtual para filtrar productos en oferta (no es categoría en BD). */
export const OFFERS_CATEGORY_SLUG = 'ofertas'

/** Slug virtual: productos en ventana de novedad (últimos N días). */
export const NOVELTIES_CATEGORY_SLUG = 'novedades'

/** Días máximos en la sección Novedades. */
export const NOVELTIES_MAX_DAYS = 10

function noveltySinceIso(maxDays: number): string {
  const since = new Date()
  since.setDate(since.getDate() - maxDays)
  return since.toISOString()
}

/** Fecha que define si el producto aparece en Novedades (edición admin o creación). */
export function productNoveltyAt(product: Product): string {
  return product.novelty_at ?? product.created_at
}

export function isProductInNovelties(
  product: Product,
  maxDays: number = NOVELTIES_MAX_DAYS
): boolean {
  if (!product.is_active || product.listed_in_store === false || getAvailableStock(product) <= 0) return false
  const since = new Date()
  since.setDate(since.getDate() - maxDays)
  return new Date(productNoveltyAt(product)) >= since
}

export const MAX_PRODUCT_IMAGES = 5

const productSelectBase = `
  *,
  product_images ( id, url, alt_text, sort_order, is_primary ),
  categories ( id, name, slug )
`

const productSelectWithVariants = `${productSelectBase.trim()},
  product_variants ( id, product_id, size_label, color_label, stock, sort_order )
`

export function productHasSizes(product: Product): boolean {
  const scheme = product.size_scheme ?? 'none'
  const hasSizeVariants =
    scheme !== 'none' && (product.product_variants?.length ?? 0) > 0
  const hasColorVariants =
    productUsesColors(product) && (product.product_variants?.length ?? 0) > 0
  return hasSizeVariants || hasColorVariants
}

export function getAvailableStock(product: Product): number {
  if (productHasSizes(product)) {
    return (product.product_variants ?? []).reduce((s, v) => s + v.stock, 0)
  }
  return product.stock
}

/** Productos de la vitrina Eluna: activos y cargados en bodega tienda virtual. */
export function isListedInOnlineStore(product: Product): boolean {
  return product.is_active && product.listed_in_store !== false
}

function filterOnlineStoreProducts(products: Product[]): Product[] {
  return products.filter(isListedInOnlineStore)
}

/** Inventario para panel admin: unidades totales o desglose por talla */
export function formatProductInventory(product: Product): string {
  const total = getAvailableStock(product)
  if (!productHasSizes(product)) {
    return `${total} uds.`
  }

  const variants = [...(product.product_variants ?? [])].sort(
    (a, b) => a.sort_order - b.sort_order || a.size_label.localeCompare(b.size_label)
  )

  if (variants.length === 0) {
    return `${total} uds. (sin tallas cargadas)`
  }

  const breakdown = variants
    .map((v) => `${variantOptionLabel(v)}: ${v.stock}`)
    .join(' · ')
  return `${total} uds. — ${breakdown}`
}

async function runProductQuery(
  categoryIds: string[] | null,
  sort: ProductSort
): Promise<Product[]> {
  const build = (select: string, listedOnly: boolean) => {
    let q = supabase.from('products').select(select).eq('is_active', true)
    if (listedOnly) q = q.eq('listed_in_store', true)
    if (sort === 'precio-asc') q = q.order('price', { ascending: true })
    else if (sort === 'precio-desc') q = q.order('price', { ascending: false })
    else q = q.order('created_at', { ascending: false })
    if (categoryIds?.length === 1) q = q.eq('category_id', categoryIds[0])
    else if (categoryIds && categoryIds.length > 1) {
      q = q.in('category_id', categoryIds)
    }
    return q
  }

  const { data, error } = await build(productSelectWithVariants, true)
  if (!error) return filterOnlineStoreProducts((data ?? []) as unknown as Product[])

  if (!/listed_in_store/i.test(error.message)) {
    const { data: fallback, error: fallbackError } = await build(productSelectBase, true)
    if (!fallbackError) return filterOnlineStoreProducts((fallback ?? []) as unknown as Product[])
    if (!/listed_in_store/i.test(fallbackError.message)) throw fallbackError
  }

  const { data: withoutListed, error: withoutListedError } = await build(
    productSelectWithVariants,
    false
  )
  if (!withoutListedError) {
    return filterOnlineStoreProducts((withoutListed ?? []) as unknown as Product[])
  }

  const { data: fallback, error: fallbackError } = await build(productSelectBase, false)
  if (fallbackError) throw fallbackError
  return filterOnlineStoreProducts((fallback ?? []) as unknown as Product[])
}

function sortProducts(products: Product[], sort: ProductSort): Product[] {
  const list = [...products]
  if (sort === 'precio-asc') {
    list.sort((a, b) => a.price - b.price)
  } else if (sort === 'precio-desc') {
    list.sort((a, b) => b.price - a.price)
  } else {
    list.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    )
  }
  return list
}

export async function fetchNewProducts(
  maxDays: number = NOVELTIES_MAX_DAYS,
  sort: ProductSort = 'recientes'
): Promise<Product[]> {
  const since = noveltySinceIso(maxDays)

  const build = (select: string, listedOnly: boolean) => {
    let q = supabase
      .from('products')
      .select(select)
      .eq('is_active', true)
      .gte('novelty_at', since)
      .order('novelty_at', { ascending: false })
    if (listedOnly) q = q.eq('listed_in_store', true)
    return q
  }

  const { data, error } = await build(productSelectWithVariants, true)

  let rows: Product[]
  if (!error) {
    rows = (data ?? []) as unknown as Product[]
  } else if (/listed_in_store/i.test(error.message)) {
    const { data: unlisted, error: unlistedError } = await build(
      productSelectWithVariants,
      false
    )
    if (!unlistedError) {
      rows = (unlisted ?? []) as unknown as Product[]
    } else {
      const { data: fallback, error: fallbackError } = await build(productSelectBase, false)
      if (fallbackError) throw fallbackError
      rows = (fallback ?? []) as unknown as Product[]
    }
  } else {
    const { data: fallback, error: fallbackError } = await build(productSelectBase, true)
    if (fallbackError && /listed_in_store/i.test(fallbackError.message)) {
      const { data: base, error: baseError } = await build(productSelectBase, false)
      if (baseError) throw baseError
      rows = (base ?? []) as unknown as Product[]
    } else if (fallbackError) {
      throw fallbackError
    } else {
      rows = (fallback ?? []) as unknown as Product[]
    }
  }

  const withStock = filterOnlineStoreProducts(rows).filter((p) => getAvailableStock(p) > 0)
  return sort === 'recientes'
    ? withStock
    : sortProducts(withStock, sort)
}

export interface CatalogFallbackResult {
  products: Product[]
  /** Categoría usada como respaldo; null = catálogo general */
  category: Category | null
  source: 'category' | 'catalog'
}

/**
 * Cuando no hay novedades/ofertas, muestra productos de la primera categoría
 * con stock, o el catálogo activo completo.
 */
export async function fetchCatalogFallbackProducts(
  sort: ProductSort = 'recientes',
  limit?: number
): Promise<CatalogFallbackResult> {
  const categories = await fetchCategories()
  for (const cat of categories) {
    const products = await fetchActiveProducts(cat.slug, sort)
    const withStock = products.filter((p) => getAvailableStock(p) > 0)
    if (withStock.length > 0) {
      return {
        products: limit ? withStock.slice(0, limit) : withStock,
        category: cat,
        source: 'category',
      }
    }
  }

  const all = (await fetchActiveProducts(null, sort)).filter(
    (p) => getAvailableStock(p) > 0
  )
  return {
    products: limit ? all.slice(0, limit) : all,
    category: null,
    source: 'catalog',
  }
}

export async function fetchProductsOnSale(
  sort: ProductSort = 'recientes'
): Promise<Product[]> {
  const build = (select: string, listedOnly: boolean) => {
    let q = supabase.from('products').select(select).eq('is_active', true).not('sale_price', 'is', null)
    if (listedOnly) q = q.eq('listed_in_store', true)
    return q
  }

  const { data, error } = await build(productSelectWithVariants, true)

  let rows: Product[]
  if (!error) {
    rows = (data ?? []) as unknown as Product[]
  } else if (/listed_in_store/i.test(error.message)) {
    const { data: unlisted, error: unlistedError } = await build(
      productSelectWithVariants,
      false
    )
    if (unlistedError) {
      const { data: fallback, error: fallbackError } = await build(productSelectBase, false)
      if (fallbackError) throw fallbackError
      rows = (fallback ?? []) as unknown as Product[]
    } else {
      rows = (unlisted ?? []) as unknown as Product[]
    }
  } else {
    const { data: fallback, error: fallbackError } = await build(productSelectBase, true)
    if (fallbackError && /listed_in_store/i.test(fallbackError.message)) {
      const { data: base, error: baseError } = await build(productSelectBase, false)
      if (baseError) throw baseError
      rows = (base ?? []) as unknown as Product[]
    } else if (fallbackError) {
      throw fallbackError
    } else {
      rows = (fallback ?? []) as unknown as Product[]
    }
  }

  return sortProducts(
    filterOnlineStoreProducts(rows).filter((p) => isProductOnSale(p) && getAvailableStock(p) > 0),
    sort
  )
}

export async function fetchActiveProducts(
  categorySlug?: string | null,
  sort: ProductSort = 'recientes'
): Promise<Product[]> {
  if (categorySlug === OFFERS_CATEGORY_SLUG) {
    return fetchProductsOnSale(sort)
  }

  if (categorySlug === NOVELTIES_CATEGORY_SLUG) {
    return fetchNewProducts(NOVELTIES_MAX_DAYS, sort)
  }

  let categoryIds: string[] | null = null

  if (categorySlug) {
    const allCategories = await fetchCategories()
    const cat = findCategoryBySlug(allCategories, categorySlug)
    if (!cat) return []
    categoryIds = getCategoryTreeIds(cat.id, allCategories)
  }

  return runProductQuery(categoryIds, sort)
}

export async function fetchProductBySlug(slug: string): Promise<Product | null> {
  const build = (select: string, listedOnly: boolean) => {
    let q = supabase.from('products').select(select).eq('slug', slug).eq('is_active', true)
    if (listedOnly) q = q.eq('listed_in_store', true)
    return q.maybeSingle()
  }

  const { data, error } = await build(productSelectWithVariants, true)

  let product: Product | null
  if (!error) {
    product = data as Product | null
  } else if (/listed_in_store/i.test(error.message)) {
    const { data: unlisted, error: unlistedError } = await build(
      productSelectWithVariants,
      false
    )
    if (!unlistedError) {
      product = unlisted as Product | null
    } else {
      const { data: fallback, error: fallbackError } = await build(productSelectBase, false)
      if (fallbackError) throw fallbackError
      product = fallback as Product | null
    }
  } else {
    const { data: fallback, error: fallbackError } = await build(productSelectBase, true)
    if (fallbackError && /listed_in_store/i.test(fallbackError.message)) {
      const { data: base, error: baseError } = await build(productSelectBase, false)
      if (baseError) throw baseError
      product = base as Product | null
    } else if (fallbackError) {
      throw fallbackError
    } else {
      product = fallback as Product | null
    }
  }

  if (!product || !isListedInOnlineStore(product)) return null
  return product
}

export function getProductImages(product: Product): ProductImage[] {
  return [...(product.product_images ?? [])].sort((a, b) => {
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1
    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  })
}

export function getPrimaryImage(product: Product): string | null {
  const images = getProductImages(product)
  return images[0]?.url ?? null
}
