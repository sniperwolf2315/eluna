export type ProductSort = 'recientes' | 'precio-asc' | 'precio-desc'

export const PRODUCT_SORT_OPTIONS: { value: ProductSort; label: string }[] = [
  { value: 'recientes', label: 'Más recientes' },
  { value: 'precio-asc', label: 'Menor precio' },
  { value: 'precio-desc', label: 'Mayor precio' },
]

export function parseProductSort(value: string | null): ProductSort {
  if (value === 'precio-asc' || value === 'precio-desc') return value
  return 'recientes'
}
