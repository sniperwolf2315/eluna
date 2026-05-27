import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CatalogToolbar } from '@/components/CatalogToolbar'
import { ProductCard } from '@/components/ProductCard'
import { fetchCatalogColors, filterProductsByColor, findCatalogColor } from '@/lib/catalogColors'
import { fetchCategories } from '@/lib/categories'
import { fetchActiveProducts } from '@/lib/products'
import type { CatalogColor } from '@/types/catalogColor'
import { parseProductSort } from '@/types/catalog'
import type { Category, Product } from '@/types/database'

interface ProductCatalogProps {
  title?: string
  limit?: number
  showFilters?: boolean
}

export function ProductCatalog({
  title = 'Catálogo',
  limit,
  showFilters = true,
}: ProductCatalogProps) {
  const [params] = useSearchParams()
  const categorySlug = params.get('categoria')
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
    fetchActiveProducts(categorySlug, sort)
      .then((data) => setProducts(limit ? data.slice(0, limit) : data))
      .catch(() => setError('Error al cargar el catálogo.'))
      .finally(() => setLoading(false))
  }, [categorySlug, sort, limit])

  const activeColor = colorSlug
    ? findCatalogColor(catalogColors, colorSlug)
    : undefined
  const visibleProducts = filterProductsByColor(
    products,
    activeColor ?? null
  )

  const activeCategory = categories.find((c) => c.slug === categorySlug)

  return (
    <div className="catalog">
      <div className="catalog-header">
        <h1>{title}</h1>
        {(activeCategory || activeColor) && (
          <p className="muted">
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
          {categorySlug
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
