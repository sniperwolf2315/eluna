import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CatalogToolbar } from '@/components/CatalogToolbar'
import { ProductCard } from '@/components/ProductCard'
import { fetchCatalogColors, filterProductsByColor, findCatalogColor } from '@/lib/catalogColors'
import { fetchCategories } from '@/lib/categories'
import {
  fetchActiveProducts,
  fetchCatalogFallbackProducts,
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
  /** Solo productos en ventana de novedad (últimos N días) */
  newArrivalsOnly?: boolean
  /** No renderizar nada si no hay productos (útil en inicio) */
  hideWhenEmpty?: boolean
  /**
   * Si la vista (novedades/ofertas) queda vacía, carga productos de una
   * categoría con stock para que la sección no se vea vacía.
   */
  fallbackWhenEmpty?: boolean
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
  fallbackWhenEmpty = false,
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
  const [fallbackCategory, setFallbackCategory] = useState<Category | null>(null)
  const [usingFallback, setUsingFallback] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchCategories().then(setCategories).catch(() => {})
    fetchCatalogColors().then(setCatalogColors).catch(() => {})
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setUsingFallback(false)
    setFallbackCategory(null)

    const wantsSpecial =
      onSaleOnly ||
      newArrivalsOnly ||
      categorySlug === NOVELTIES_CATEGORY_SLUG ||
      categorySlug === OFFERS_CATEGORY_SLUG

    const load = onSaleOnly || categorySlug === OFFERS_CATEGORY_SLUG
      ? fetchProductsOnSale(sort)
      : newArrivalsOnly || categorySlug === NOVELTIES_CATEGORY_SLUG
        ? fetchNewProducts(NOVELTIES_MAX_DAYS, sort)
        : fetchActiveProducts(categorySlug, sort)

    load
      .then(async (data) => {
        if (cancelled) return
        if (data.length > 0 || !fallbackWhenEmpty || !wantsSpecial) {
          setProducts(limit ? data.slice(0, limit) : data)
          return
        }

        const fallback = await fetchCatalogFallbackProducts(sort, limit)
        if (cancelled) return
        setProducts(fallback.products)
        setFallbackCategory(fallback.category)
        setUsingFallback(fallback.products.length > 0)
      })
      .catch(() => {
        if (!cancelled) setError('Error al cargar el catálogo.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [categorySlug, sort, limit, onSaleOnly, newArrivalsOnly, fallbackWhenEmpty])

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
        {(activeCategory || activeColor || isOffersView || isNoveltiesView || usingFallback) && (
          <p className="muted">
            {usingFallback ? (
              <>
                {isNoveltiesView
                  ? `Sin novedades en los últimos ${NOVELTIES_MAX_DAYS} días`
                  : isOffersView
                    ? 'Sin ofertas activas por ahora'
                    : 'Sin resultados'}
                {' — '}
                mostrando{' '}
                <strong>
                  {fallbackCategory?.name ?? 'catálogo'}
                </strong>
              </>
            ) : (
              <>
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
              </>
            )}
          </p>
        )}
      </div>
      )}

      {!showTitle && usingFallback && (
        <p className="muted small catalog-fallback-hint">
          {isNoveltiesView
            ? `Sin novedades recientes — te mostramos ${fallbackCategory?.name ?? 'el catálogo'}.`
            : isOffersView
              ? `Sin ofertas activas — te mostramos ${fallbackCategory?.name ?? 'el catálogo'}.`
              : `Te mostramos ${fallbackCategory?.name ?? 'el catálogo'}.`}
        </p>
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
              ? `No hay novedades en los últimos ${NOVELTIES_MAX_DAYS} días.`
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
