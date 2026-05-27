import { supabase } from '@/lib/supabase'
import type { CatalogColor } from '@/types/catalogColor'
import type { Product } from '@/types/database'
import { getCustomerVariants } from '@/lib/variants'

export function normalizeColorKey(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
}

export async function fetchCatalogColors(options?: {
  includeInactive?: boolean
}): Promise<CatalogColor[]> {
  let q = supabase
    .from('catalog_colors')
    .select('id, name, slug, hex, sort_order, is_active')
    .order('sort_order', { ascending: true })

  if (!options?.includeInactive) {
    q = q.eq('is_active', true)
  }

  const { data, error } = await q

  if (error) throw error
  return (data ?? []) as CatalogColor[]
}

export function findCatalogColor(
  colors: CatalogColor[],
  slugOrName: string
): CatalogColor | undefined {
  const key = normalizeColorKey(slugOrName)
  return colors.find(
    (c) => normalizeColorKey(c.slug) === key || normalizeColorKey(c.name) === key
  )
}

export function colorLabelMatches(
  label: string | null | undefined,
  color: CatalogColor
): boolean {
  if (!label) return false
  const key = normalizeColorKey(label)
  return key === normalizeColorKey(color.slug) || key === normalizeColorKey(color.name)
}

/** Producto con stock en el color indicado (opciones o variantes). */
export function productHasCatalogColor(product: Product, color: CatalogColor): boolean {
  if (product.color_options?.some((o) => colorLabelMatches(o, color))) return true

  return getCustomerVariants(product).some((v) => colorLabelMatches(v.color_label, color))
}

export function filterProductsByColor(
  products: Product[],
  color: CatalogColor | null
): Product[] {
  if (!color) return products
  return products.filter((p) => productHasCatalogColor(p, color))
}

/** Convierte color_options guardados (nombre o slug) a slugs del catálogo. */
export function productColorOptionsToSlugs(
  options: string[] | undefined,
  catalogColors: CatalogColor[]
): string[] {
  const slugs: string[] = []
  for (const o of options ?? []) {
    const found = findCatalogColor(catalogColors, o)
    slugs.push(found?.slug ?? normalizeColorKey(o))
  }
  return [...new Set(slugs)]
}

export function uniqueInStockColorSlugs(product: Product): string[] {
  const slugs = new Set<string>()
  for (const v of getCustomerVariants(product)) {
    if (v.color_label) slugs.add(normalizeColorKey(v.color_label))
  }
  for (const o of product.color_options ?? []) {
    if (o) slugs.add(normalizeColorKey(o))
  }
  return [...slugs]
}
