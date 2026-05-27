export type SizeScheme = 'none' | 'nino' | 'adulto'

export const SIZE_SCHEME_OPTIONS: { value: SizeScheme; label: string }[] = [
  { value: 'none', label: 'Sin tallas (un solo stock)' },
  { value: 'nino', label: 'Niño — tallas 0 a 16' },
  { value: 'adulto', label: 'Adulto — XS a XL' },
]

/** Tallas niño (pijamas, ropa infantil) */
export const SIZES_NINO = ['0', '2', '4', '6', '8', '10', '12', '14', '16'] as const

/** Tallas adulto */
export const SIZES_ADULTO = ['XS', 'S', 'M', 'L', 'XL'] as const

export function getSizesForScheme(scheme: SizeScheme): readonly string[] {
  if (scheme === 'nino') return SIZES_NINO
  if (scheme === 'adulto') return SIZES_ADULTO
  return []
}

export function formatSizeScheme(scheme: SizeScheme): string {
  const opt = SIZE_SCHEME_OPTIONS.find((o) => o.value === scheme)
  return opt?.label ?? scheme
}

export function totalVariantStock(
  variants: { stock: number }[] | undefined
): number {
  return (variants ?? []).reduce((s, v) => s + v.stock, 0)
}

export function buildDefaultVariants(scheme: SizeScheme): {
  sizeLabel: string
  colorLabel: string
  stock: number
  enabled: boolean
}[] {
  return getSizesForScheme(scheme).map((label) => ({
    sizeLabel: label,
    colorLabel: '',
    stock: 0,
    enabled: false,
  }))
}
