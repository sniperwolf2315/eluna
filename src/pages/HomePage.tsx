import { Link, useNavigate } from 'react-router-dom'
import { NOVELTIES_CATEGORY_SLUG, OFFERS_CATEGORY_SLUG } from '@/lib/products'
import { ProductCatalog } from '@/components/ProductCatalog'

export function HomePage() {
  const navigate = useNavigate()

  return (
    <div className="page">
      <section
        className="hero hero--welcome"
        aria-label="Eluna. Sueña bonito, vive bonito."
      >
        <img
          src="/images/hero-eluna.png"
          alt=""
          className="hero-bg"
          decoding="async"
          fetchPriority="high"
          draggable={false}
        />
        <div className="hero-overlay" aria-hidden />
        <div className="hero-content">
          <p className="hero-message">
            Sueña bonito, vive bonito.
          </p>
          <Link
            to="/productos"
            className="btn btn-primary hero-cta"
            onClick={(e) => {
              e.preventDefault()
              navigate('/productos')
            }}
          >
            Ver catálogo completo
          </Link>
        </div>
      </section>

      <section className="section section-offers">
        <div className="section-header-inline">
          <h2>Ofertas</h2>
          <Link
            to={`/productos?categoria=${OFFERS_CATEGORY_SLUG}`}
            className="small"
            onClick={(e) => {
              e.preventDefault()
              navigate(`/productos?categoria=${OFFERS_CATEGORY_SLUG}`)
            }}
          >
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
          fallbackWhenEmpty
        />
      </section>

      <section className="section section-novelties">
        <div className="section-header-inline">
          <h2>Novedades</h2>
          <Link
            to={`/productos?categoria=${NOVELTIES_CATEGORY_SLUG}`}
            className="small"
            onClick={(e) => {
              e.preventDefault()
              navigate(`/productos?categoria=${NOVELTIES_CATEGORY_SLUG}`)
            }}
          >
            Ver todas →
          </Link>
        </div>
        <p className="muted small section-novelties-hint">
          Conoce lo más nuevo de nuestra colección.
        </p>
        <ProductCatalog
          title="Novedades"
          limit={8}
          showFilters={false}
          showTitle={false}
          newArrivalsOnly
          fallbackWhenEmpty
        />
      </section>
    </div>
  )
}
