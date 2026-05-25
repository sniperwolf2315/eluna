import { Link, useSearchParams } from 'react-router-dom'
import type { Category } from '@/types/database'

interface CategoryFilterProps {
  categories: Category[]
  basePath?: string
}

export function CategoryFilter({ categories, basePath = '/productos' }: CategoryFilterProps) {
  const [params, setParams] = useSearchParams()
  const active = params.get('categoria')

  function setCategory(slug: string | null) {
    const next = new URLSearchParams(params)
    if (slug) next.set('categoria', slug)
    else next.delete('categoria')
    setParams(next)
  }

  return (
    <div className="category-filter" role="tablist" aria-label="Filtrar por categoría">
      <button
        type="button"
        role="tab"
        aria-selected={!active}
        className={`filter-chip ${!active ? 'active' : ''}`}
        onClick={() => setCategory(null)}
      >
        Todas
      </button>
      {categories.map((cat) => (
        <button
          key={cat.id}
          type="button"
          role="tab"
          aria-selected={active === cat.slug}
          className={`filter-chip ${active === cat.slug ? 'active' : ''}`}
          onClick={() => setCategory(cat.slug)}
        >
          {cat.name}
        </button>
      ))}
      {active && (
        <Link to={basePath} className="filter-clear small">
          Limpiar filtro
        </Link>
      )}
    </div>
  )
}
