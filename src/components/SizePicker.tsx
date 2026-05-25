import type { ProductVariant } from '@/types/database'

interface SizePickerProps {
  variants: ProductVariant[]
  selectedId: string | null
  onSelect: (variant: ProductVariant) => void
}

export function SizePicker({ variants, selectedId, onSelect }: SizePickerProps) {
  const sorted = [...variants].sort((a, b) => a.sort_order - b.sort_order)

  return (
    <div className="size-picker">
      <p className="size-picker-label">Talla *</p>
      <div className="size-picker-grid" role="listbox" aria-label="Seleccionar talla">
        {sorted.map((v) => {
          const out = v.stock <= 0
          const active = selectedId === v.id
          return (
            <button
              key={v.id}
              type="button"
              role="option"
              aria-selected={active}
              disabled={out}
              className={`size-chip ${active ? 'active' : ''} ${out ? 'disabled' : ''}`}
              onClick={() => onSelect(v)}
            >
              {v.size_label}
              {out && <span className="size-chip-sub">Agotada</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
