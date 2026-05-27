import { VariantChipLabel } from '@/components/VariantChipLabel'
import { getCustomerVariants } from '@/lib/variants'
import type { CatalogColor } from '@/types/catalogColor'
import type { Product, ProductVariant } from '@/types/database'

interface SizePickerProps {
  product: Product
  catalogColors: CatalogColor[]
  selectedId: string | null
  onSelect: (variant: ProductVariant) => void
}

export function SizePicker({ product, catalogColors, selectedId, onSelect }: SizePickerProps) {
  const available = getCustomerVariants(product)
  const hasColors = Boolean(product.use_colors)
  const hasSizes = (product.size_scheme ?? 'none') !== 'none'

  let label = 'Opción *'
  if (hasSizes && hasColors) label = 'Talla y color *'
  else if (hasSizes) label = 'Talla *'
  else if (hasColors) label = 'Color *'

  if (available.length === 0) {
    return (
      <p className="muted" role="status">
        Sin stock disponible en este momento.
      </p>
    )
  }

  return (
    <div className="size-picker">
      <p className="size-picker-label">{label}</p>
      <div className="size-picker-grid" role="listbox" aria-label="Seleccionar variante">
        {available.map((v) => {
          const active = selectedId === v.id
          return (
            <button
              key={v.id}
              type="button"
              role="option"
              aria-selected={active}
              className={`size-chip ${active ? 'active' : ''}`}
              onClick={() => onSelect(v)}
            >
              <VariantChipLabel variant={v} catalogColors={catalogColors} />
            </button>
          )
        })}
      </div>
    </div>
  )
}
