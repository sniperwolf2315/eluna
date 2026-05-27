import { ColorFlowerBySlug } from '@/components/ColorFlower'
import type { CatalogColor } from '@/types/catalogColor'
import type { ProductVariant } from '@/types/database'

interface VariantChipLabelProps {
  variant: Pick<ProductVariant, 'size_label' | 'color_label'>
  catalogColors: CatalogColor[]
}

export function VariantChipLabel({ variant, catalogColors }: VariantChipLabelProps) {
  const hasSize = Boolean(variant.size_label)
  const hasColor = Boolean(variant.color_label)

  return (
    <span className="variant-chip-label">
      {hasSize && <span className="variant-chip-size">{variant.size_label}</span>}
      {hasSize && hasColor && <span className="variant-chip-sep" aria-hidden="true" />}
      {hasColor && (
        <ColorFlowerBySlug
          slugOrName={variant.color_label}
          catalogColors={catalogColors}
          size="sm"
        />
      )}
      {!hasSize && !hasColor && <span>Único</span>}
    </span>
  )
}
