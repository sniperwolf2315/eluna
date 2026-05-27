import { useSearchParams } from 'react-router-dom'
import { ColorFlower } from '@/components/ColorFlower'
import type { CatalogColor } from '@/types/catalogColor'

interface ColorFilterProps {
  colors: CatalogColor[]
}

export function ColorFilter({ colors }: ColorFilterProps) {
  const [params, setParams] = useSearchParams()
  const activeSlug = params.get('color')

  function setColor(slug: string | null) {
    const next = new URLSearchParams(params)
    if (slug) next.set('color', slug)
    else next.delete('color')
    setParams(next)
  }

  if (colors.length === 0) return null

  return (
    <div className="color-filter" role="group" aria-label="Filtrar por color">
      <span className="color-filter-label">Color</span>
      <div className="color-filter-flowers">
        <button
          type="button"
          className={`color-filter-btn ${!activeSlug ? 'active' : ''}`}
          aria-pressed={!activeSlug}
          onClick={() => setColor(null)}
          title="Todos los colores"
        >
          <span className="color-filter-all">Todos</span>
        </button>
        {colors.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`color-filter-btn ${activeSlug === c.slug ? 'active' : ''}`}
            aria-pressed={activeSlug === c.slug}
            onClick={() => setColor(activeSlug === c.slug ? null : c.slug)}
          >
            <ColorFlower
              hex={c.hex}
              label={c.name}
              size="md"
              selected={activeSlug === c.slug}
            />
          </button>
        ))}
      </div>
    </div>
  )
}
