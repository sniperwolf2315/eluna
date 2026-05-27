import { getSizesForScheme, type SizeScheme } from '@/lib/sizes'
import { variantKey } from '@/lib/variants'
import type { VariantInput } from '@/lib/admin'

interface ProductVariantEditorProps {
  scheme: SizeScheme
  useColors: boolean
  colorOptions: string[]
  variants: VariantInput[]
  onChange: (variants: VariantInput[]) => void
}

export function ProductVariantEditor({
  scheme,
  useColors,
  colorOptions,
  variants,
  onChange,
}: ProductVariantEditorProps) {
  const usesSizes = scheme !== 'none'
  const colors = useColors ? colorOptions.filter(Boolean) : ['']

  if (!usesSizes && !useColors) return null
  if (useColors && colors.length === 0) {
    return (
      <p className="muted small" role="status">
        Añade al menos un color arriba para configurar el inventario.
      </p>
    )
  }

  const sizeLabels = usesSizes ? [...getSizesForScheme(scheme)] : ['']

  function updateRow(sizeLabel: string, colorLabel: string, patch: Partial<VariantInput>) {
    const key = variantKey(sizeLabel, colorLabel)
    const hasRow = variants.some((v) => variantKey(v.sizeLabel, v.colorLabel) === key)
    if (!hasRow) {
      onChange([...variants, { sizeLabel, colorLabel, stock: 0, enabled: false, ...patch }])
      return
    }
    onChange(
      variants.map((v) =>
        variantKey(v.sizeLabel, v.colorLabel) === key ? { ...v, ...patch } : v
      )
    )
  }

  function rowFor(sizeLabel: string, colorLabel: string): VariantInput {
    return (
      variants.find((v) => variantKey(v.sizeLabel, v.colorLabel) === variantKey(sizeLabel, colorLabel)) ?? {
        sizeLabel,
        colorLabel,
        stock: 0,
        enabled: false,
      }
    )
  }

  if (useColors && usesSizes) {
    return (
      <fieldset className="size-variant-editor">
        <legend>Stock por talla y color — marca las combinaciones que vendes</legend>
        <div className="variant-matrix-wrap">
          <table className="variant-matrix">
            <thead>
              <tr>
                <th>Talla</th>
                {colors.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sizeLabels.map((size) => (
                <tr key={size}>
                  <th scope="row">{size}</th>
                  {colors.map((color) => {
                    const row = rowFor(size, color)
                    return (
                      <td key={color}>
                        <label className="checkbox-label size-variant-check">
                          <input
                            type="checkbox"
                            checked={row.enabled}
                            onChange={(e) =>
                              updateRow(size, color, { enabled: e.target.checked })
                            }
                          />
                        </label>
                        <input
                          type="number"
                          min={0}
                          className="variant-matrix-stock"
                          disabled={!row.enabled}
                          value={row.stock}
                          aria-label={`Stock ${size} ${color}`}
                          onChange={(e) =>
                            updateRow(size, color, {
                              stock: Math.max(0, Number(e.target.value)),
                            })
                          }
                        />
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </fieldset>
    )
  }

  if (useColors && !usesSizes) {
    return (
      <fieldset className="size-variant-editor">
        <legend>Stock por color</legend>
        <div className="size-variant-grid">
          {colors.map((color) => {
            const row = rowFor('', color)
            return (
              <div key={color} className={`size-variant-row ${row.enabled ? '' : 'muted-row'}`}>
                <label className="checkbox-label size-variant-check">
                  <input
                    type="checkbox"
                    checked={row.enabled}
                    onChange={(e) => updateRow('', color, { enabled: e.target.checked })}
                  />
                  <span className="size-variant-name">{color}</span>
                </label>
                <label className="size-variant-stock">
                  Stock
                  <input
                    type="number"
                    min={0}
                    disabled={!row.enabled}
                    value={row.stock}
                    onChange={(e) =>
                      updateRow('', color, { stock: Math.max(0, Number(e.target.value)) })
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

  return (
    <fieldset className="size-variant-editor">
      <legend>Tallas disponibles — marca las que vendes e indica stock</legend>
      <div className="size-variant-grid">
        {sizeLabels.map((label) => {
          const row = rowFor(label, '')
          return (
            <div key={label} className={`size-variant-row ${row.enabled ? '' : 'muted-row'}`}>
              <label className="checkbox-label size-variant-check">
                <input
                  type="checkbox"
                  checked={row.enabled}
                  onChange={(e) => updateRow(label, '', { enabled: e.target.checked })}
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
                    updateRow(label, '', { stock: Math.max(0, Number(e.target.value)) })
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
