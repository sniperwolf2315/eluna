import { Link } from 'react-router-dom'
import { NOVELTIES_CATEGORY_SLUG, OFFERS_CATEGORY_SLUG } from '@/lib/products'
import { ProductCatalog } from '@/components/ProductCatalog'

export function HomePage() {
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
