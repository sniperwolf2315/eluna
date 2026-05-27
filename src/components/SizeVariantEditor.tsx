import { getSizesForScheme, type SizeScheme } from '@/lib/sizes'
import type { VariantInput } from '@/lib/admin'

interface SizeVariantEditorProps {
  scheme: SizeScheme
  variants: VariantInput[]
  onChange: (variants: VariantInput[]) => void
}

export function SizeVariantEditor({ scheme, variants, onChange }: SizeVariantEditorProps) {
  if (scheme === 'none') return null

  const labels = getSizesForScheme(scheme)

  function updateLabel(label: string, patch: Partial<VariantInput>) {
    onChange(
      variants.map((v) =>
        v.sizeLabel === label && !v.colorLabel ? { ...v, ...patch } : v
      )
    )
  }

  return (
    <fieldset className="size-variant-editor">
      <legend>Tallas disponibles — indica stock por talla</legend>
      <div className="size-variant-grid">
        {labels.map((label) => {
          const row = variants.find((v) => v.sizeLabel === label && !v.colorLabel) ?? {
            sizeLabel: label,
            colorLabel: '',
            stock: 0,
            enabled: false,
          }
          return (
            <div key={label} className={`size-variant-row ${row.enabled ? '' : 'muted-row'}`}>
              <label className="checkbox-label size-variant-check">
                <input
                  type="checkbox"
                  checked={row.enabled}
                  onChange={(e) => updateLabel(label, { enabled: e.target.checked })}
                />
                <span className="size-variant-name">{label}</span>
              </label>
              <label className="size-variant-stock">
                Stock
                <input
                  type="number"
                  min={0}
                  disabled={!row.enabled}
                  value={row.stock}
                  onChange={(e) =>
                    updateLabel(label, { stock: Math.max(0, Number(e.target.value)) })
                  }
                />
              </label>
            </div>
          )
        })}
      </div>
    </fieldset>
  )
}
