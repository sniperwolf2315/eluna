import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchCategories } from '@/lib/categories'
import { NOVELTIES_CATEGORY_SLUG, OFFERS_CATEGORY_SLUG } from '@/lib/products'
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
            <Link
              to={`/productos?categoria=${OFFERS_CATEGORY_SLUG}`}
              className="filter-chip filter-chip-offer"
            >
              Ofertas
            </Link>
            <Link
              to={`/productos?categoria=${NOVELTIES_CATEGORY_SLUG}`}
              className="filter-chip"
            >
              Novedades
            </Link>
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

      <section className="section section-offers">
        <div className="section-header-inline">
          <h2>Ofertas</h2>
          <Link to={`/productos?categoria=${OFFERS_CATEGORY_SLUG}`} className="small">
            Ver todas →
          </Link>
        </div>
        <ProductCatalog
          title="Ofertas"
          limit={8}
          showFilters={false}
          showTitle={false}
          onSaleOnly
          hideWhenEmpty
        />
      </section>

      <section className="section section-novelties">
        <div className="section-header-inline">
          <h2>Novedades</h2>
          <Link to={`/productos?categoria=${NOVELTIES_CATEGORY_SLUG}`} className="small">
            Ver todas →
          </Link>
        </div>
        <p className="muted small section-novelties-hint">
          Productos agregados en los últimos 10 días, del más nuevo al más antiguo.
        </p>
        <ProductCatalog
          title="Novedades"
          limit={8}
          showFilters={false}
          showTitle={false}
          newArrivalsOnly
          hideWhenEmpty
        />
      </section>
    </div>
  )
}
