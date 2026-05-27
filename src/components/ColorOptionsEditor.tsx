import { useState, type FormEvent } from 'react'

interface ColorOptionsEditorProps {
  colors: string[]
  onChange: (colors: string[]) => void
}

export function ColorOptionsEditor({ colors, onChange }: ColorOptionsEditorProps) {
  const [draft, setDraft] = useState('')

  function addColor(e: FormEvent) {
    e.preventDefault()
    const name = draft.trim()
    if (!name) return
    if (colors.some((c) => c.toLowerCase() === name.toLowerCase())) {
      setDraft('')
      return
    }
    onChange([...colors, name])
    setDraft('')
  }

  return (
    <fieldset className="color-options-editor">
      <legend>Colores del producto</legend>
      <p className="muted small">
        Añade cada color disponible. Luego indica stock por talla y color (o solo por color).
      </p>
      <form className="color-options-add" onSubmit={addColor}>
        <input
          type="text"
          placeholder="Ej. Negro, Rosa, Blanco"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="submit" className="btn btn-ghost">
          Añadir color
        </button>
      </form>
      {colors.length > 0 && (
        <ul className="color-options-list">
          {colors.map((color) => (
            <li key={color}>
              <span>{color}</span>
              <button
                type="button"
                className="btn btn-ghost small"
                aria-label={`Quitar ${color}`}
                onClick={() => onChange(colors.filter((c) => c !== color))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  )
}
