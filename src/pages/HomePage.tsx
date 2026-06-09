import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CategoryTreeNav } from '@/components/CategoryTreeNav'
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
      <section
        className="hero hero--welcome"
        aria-label="Eluna. Comodidad, estilo y momentos especiales."
      >
        <img
          src="/images/hero-eluna.png"
          alt=""
          className="hero-bg"
          decoding="async"
          fetchPriority="high"
        />
        <div className="hero-overlay" aria-hidden />
        <div className="hero-content">
          <p className="hero-message">
            Comodidad, estilo y momentos especiales.
          </p>
          <Link to="/productos" className="btn btn-primary hero-cta">
            Ver catálogo completo
          </Link>
        </div>
      </section>

      {categories.length > 0 && (
        <section className="section">
          <h2>Categorías</h2>
          <CategoryTreeNav categories={categories} linkMode showSpecials />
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
          Productos creados o actualizados en los últimos 10 días, del más reciente al
          más antiguo.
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
