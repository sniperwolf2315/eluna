import { ColorFlower } from '@/components/ColorFlower'
import type { CatalogColor } from '@/types/catalogColor'

interface ColorOptionsEditorProps {
  /** Slugs de colores seleccionados (ej. rojo, negro) */
  selectedSlugs: string[]
  catalogColors: CatalogColor[]
  onChange: (slugs: string[]) => void
}

export function ColorOptionsEditor({
  selectedSlugs,
  catalogColors,
  onChange,
}: ColorOptionsEditorProps) {
  function toggle(slug: string) {
    if (selectedSlugs.includes(slug)) {
      onChange(selectedSlugs.filter((s) => s !== slug))
    } else {
      onChange([...selectedSlugs, slug])
    }
  }

  return (
    <fieldset className="color-options-editor">
      <legend>Colores del producto</legend>
      <p className="muted small">
        Elige los colores que vendes. Luego indica stock por talla y color (o solo por color).
      </p>
      {catalogColors.length === 0 ? (
        <p className="error-text small">No hay colores en el catálogo. Ejecuta la migración en Supabase.</p>
      ) : (
        <div className="color-options-pick" role="group" aria-label="Seleccionar colores">
          {catalogColors.map((c) => {
            const on = selectedSlugs.includes(c.slug)
            return (
              <button
                key={c.id}
                type="button"
                className={`color-options-pick-btn ${on ? 'active' : ''}`}
                aria-pressed={on}
                onClick={() => toggle(c.slug)}
              >
                <ColorFlower hex={c.hex} label={c.name} size="md" selected={on} />
              </button>
            )
          })}
        </div>
      )}
    </fieldset>
  )
}
