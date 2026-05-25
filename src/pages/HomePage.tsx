import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchCategories } from '@/lib/categories'
import { ProductCatalog } from '@/components/ProductCatalog'
import type { Category } from '@/types/database'

export function HomePage() {
  const [categories, setCategories] = useState<Category[]>([])

  useEffect(() => {
    fetchCategories().then(setCategories).catch(() => {})
  }, [])

  return (
    <div className="page">
      <section className="hero">
        <h1>Bienvenido a Eluna</h1>
        <p>Tu catálogo online con envío a todo Colombia.</p>
        <Link to="/productos" className="btn btn-primary">
          Ver catálogo completo
        </Link>
      </section>

      {categories.length > 0 && (
        <section className="section">
          <h2>Categorías</h2>
          <div className="category-filter">
            {categories.map((cat) => (
              <Link
                key={cat.id}
                to={`/productos?categoria=${cat.slug}`}
                className="filter-chip"
              >
                {cat.name}
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="section">
        <ProductCatalog title="Destacados" limit={8} showFilters={false} />
      </section>
    </div>
  )
}
