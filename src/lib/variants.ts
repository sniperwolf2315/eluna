import type { Product, ProductVariant } from '@/types/database'

/** Variantes visibles al cliente: solo con stock disponible. */
export function getCustomerVariants(product: Product): ProductVariant[] {
  return [...(product.product_variants ?? [])]
    .filter((v) => v.stock > 0)
    .sort(
      (a, b) =>
        a.sort_order - b.sort_order ||
        a.color_label.localeCompare(b.color_label) ||
        a.size_label.localeCompare(b.size_label)
    )
}

export function variantOptionLabel(
  v: Pick<ProductVariant, 'size_label'> & { color_label?: string }
): string {
  const parts: string[] = []
  if (v.size_label) parts.push(v.size_label)
  const color = v.color_label ?? ''
  if (color) parts.push(color)
  return parts.join(' · ') || 'Único'
}

export function variantKey(sizeLabel: string, colorLabel: string): string {
  return `${sizeLabel}\u0000${colorLabel}`
}

export function productUsesColors(product: Product): boolean {
  return Boolean(product.use_colors && (product.color_options?.length ?? 0) > 0)
}

export function formatLineItemName(
  name: string,
  sizeLabel?: string | null,
  colorLabel?: string | null
): string {
  const parts: string[] = []
  if (sizeLabel) parts.push(`Talla ${sizeLabel}`)
  if (colorLabel) parts.push(colorLabel)
  if (parts.length === 0) return name
  return `${name} (${parts.join(' · ')})`
}

export function catalogVariantHint(product: Product): string | null {
  const labels = getCustomerVariants(product).map(variantOptionLabel)
  if (labels.length === 0) return null
  if (labels.length <= 4) return labels.join(', ')
  return `${labels.slice(0, 3).join(', ')} +${labels.length - 3}`
}
