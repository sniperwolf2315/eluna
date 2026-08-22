import { ColorFlower } from '@/components/ColorFlower'
import { getSizesForScheme, type SizeScheme } from '@/lib/sizes'
import { variantKey } from '@/lib/variants'
import type { VariantInput } from '@/lib/admin'
import type { CatalogColor } from '@/types/catalogColor'

interface ProductVariantEditorProps {
  scheme: SizeScheme
  useColors: boolean
  colorOptions: string[]
  catalogColors: CatalogColor[]
  variants: VariantInput[]
  onChange: (variants: VariantInput[]) => void
  lockStock?: boolean
}

export function ProductVariantEditor({
  scheme,
  useColors,
  colorOptions,
  catalogColors,
  variants,
  onChange,
  lockStock = false,
}: ProductVariantEditorProps) {
  const usesSizes = scheme !== 'none'
  const colors = useColors ? colorOptions.filter(Boolean) : ['']
  const colorMeta = (slug: string) => catalogColors.find((c) => c.slug === slug)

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
        <legend>
          Stock por talla y color — marca las combinaciones que vendes
          {lockStock ? ' (cantidades en Control de inventario)' : ''}
        </legend>
        <div className="variant-matrix-wrap">
          <table className="variant-matrix">
            <thead>
              <tr>
                <th>Talla</th>
                {colors.map((slug) => {
                  const meta = colorMeta(slug)
                  return (
                    <th key={slug}>
                      {meta ? (
                        <ColorFlower hex={meta.hex} label={meta.name} size="sm" />
                      ) : (
                        slug
                      )}
                    </th>
                  )
                })}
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
                          disabled={!row.enabled || lockStock}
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
          {colors.map((slug) => {
            const row = rowFor('', slug)
            const meta = colorMeta(slug)
            return (
              <div key={slug} className={`size-variant-row ${row.enabled ? '' : 'muted-row'}`}>
                <label className="checkbox-label size-variant-check">
                  <input
                    type="checkbox"
                    checked={row.enabled}
                    onChange={(e) => updateRow('', slug, { enabled: e.target.checked })}
                  />
                  <span className="size-variant-name">
                    {meta ? (
                      <ColorFlower hex={meta.hex} label={meta.name} size="sm" />
                    ) : (
                      slug
                    )}
                  </span>
                </label>
                <label className="size-variant-stock">
                  Stock
                  <input
                    type="number"
                    min={0}
                    disabled={!row.enabled || lockStock}
                    value={row.stock}
                    onChange={(e) =>
                      updateRow('', slug, { stock: Math.max(0, Number(e.target.value)) })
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
                  disabled={!row.enabled || lockStock}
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
