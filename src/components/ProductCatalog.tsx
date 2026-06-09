import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CatalogToolbar } from '@/components/CatalogToolbar'
import { ProductCard } from '@/components/ProductCard'
import { fetchCatalogColors, filterProductsByColor, findCatalogColor } from '@/lib/catalogColors'
import { fetchCategories } from '@/lib/categories'
import {
  fetchActiveProducts,
  fetchNewProducts,
  fetchProductsOnSale,
  NOVELTIES_CATEGORY_SLUG,
  NOVELTIES_MAX_DAYS,
  OFFERS_CATEGORY_SLUG,
} from '@/lib/products'
import type { CatalogColor } from '@/types/catalogColor'
import { parseProductSort } from '@/types/catalog'
import type { Category, Product } from '@/types/database'

interface ProductCatalogProps {
  title?: string
  limit?: number
  showFilters?: boolean
  /** Solo productos con precio de oferta activo */
  onSaleOnly?: boolean
  /** Solo productos agregados en los últimos días (Novedades) */
  newArrivalsOnly?: boolean
  /** No renderizar nada si no hay productos (útil en inicio) */
  hideWhenEmpty?: boolean
  /** Mostrar título del bloque (desactivar si el padre ya tiene encabezado) */
  showTitle?: boolean
}

export function ProductCatalog({
  title = 'Catálogo',
  limit,
  showFilters = true,
  onSaleOnly = false,
  newArrivalsOnly = false,
  hideWhenEmpty = false,
  showTitle = true,
}: ProductCatalogProps) {
  const [params] = useSearchParams()
  const categorySlug = onSaleOnly
    ? OFFERS_CATEGORY_SLUG
    : newArrivalsOnly
      ? NOVELTIES_CATEGORY_SLUG
      : params.get('categoria')
  const colorSlug = params.get('color')
  const sort = parseProductSort(params.get('orden'))
  const [categories, setCategories] = useState<Category[]>([])
  const [catalogColors, setCatalogColors] = useState<CatalogColor[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchCategories().then(setCategories).catch(() => {})
    fetchCatalogColors().then(setCatalogColors).catch(() => {})
  }, [])

  useEffect(() => {
    setLoading(true)
    setError(null)
    const load = onSaleOnly
      ? fetchProductsOnSale(sort)
      : newArrivalsOnly || categorySlug === NOVELTIES_CATEGORY_SLUG
        ? fetchNewProducts(NOVELTIES_MAX_DAYS, sort)
        : fetchActiveProducts(categorySlug, sort)

    load
      .then((data) => setProducts(limit ? data.slice(0, limit) : data))
      .catch(() => setError('Error al cargar el catálogo.'))
      .finally(() => setLoading(false))
  }, [categorySlug, sort, limit, onSaleOnly, newArrivalsOnly])

  const activeColor = colorSlug
    ? findCatalogColor(catalogColors, colorSlug)
    : undefined
  const visibleProducts = filterProductsByColor(
    products,
    activeColor ?? null
  )

  const activeCategory = categories.find((c) => c.slug === categorySlug)
  const isOffersView = categorySlug === OFFERS_CATEGORY_SLUG
  const isNoveltiesView = categorySlug === NOVELTIES_CATEGORY_SLUG

  if (hideWhenEmpty && !loading && !error && products.length === 0) {
    return null
  }

  return (
    <div className="catalog">
      {showTitle && (
      <div className="catalog-header">
        <h1>
          {isOffersView && title === 'Catálogo'
            ? 'Ofertas'
            : isNoveltiesView && title === 'Catálogo'
              ? 'Novedades'
              : title}
        </h1>
        {(activeCategory || activeColor || isOffersView || isNoveltiesView) && (
          <p className="muted">
            {isOffersView && !activeCategory && (
              <>
                Categoría: <strong>Ofertas</strong>
              </>
            )}
            {isNoveltiesView && !activeCategory && (
              <>
                Categoría: <strong>Novedades</strong>
                {' '}
                <span className="small">(últimos {NOVELTIES_MAX_DAYS} días)</span>
              </>
            )}
            {activeCategory && (
              <>
                Categoría: <strong>{activeCategory.name}</strong>
              </>
            )}
            {activeCategory && activeColor && ' · '}
            {activeColor && (
              <>
                Color: <strong>{activeColor.name}</strong>
              </>
            )}
          </p>
        )}
      </div>
      )}

      {showFilters && (
        <CatalogToolbar
          categories={categories}
          catalogColors={catalogColors}
          showCategoryFilter={categories.length > 0}
        />
      )}

      {loading && <p className="muted">Cargando productos…</p>}
      {error && <p className="error-text">{error}</p>}
      {!loading && !error && products.length === 0 && (
        <p className="muted">
          {isOffersView
            ? 'No hay productos en oferta por ahora.'
            : isNoveltiesView
              ? `No hay productos nuevos en los últimos ${NOVELTIES_MAX_DAYS} días.`
              : categorySlug
              ? 'No hay productos en esta categoría.'
              : 'No hay productos disponibles por ahora.'}
        </p>
      )}
      {!loading && !error && products.length > 0 && visibleProducts.length === 0 && (
        <p className="muted">
          {activeColor
            ? `No hay productos disponibles en ${activeColor.name}.`
            : 'No hay productos con estos filtros.'}
        </p>
      )}

      <div className="product-grid">
        {visibleProducts.map((p) => (
          <ProductCard key={p.id} product={p} catalogColors={catalogColors} />
        ))}
      </div>
    </div>
  )
}
