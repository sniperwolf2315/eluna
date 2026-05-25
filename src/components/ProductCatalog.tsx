import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CatalogToolbar } from '@/components/CatalogToolbar'
import { ProductCard } from '@/components/ProductCard'
import { fetchCategories } from '@/lib/categories'
import { fetchActiveProducts } from '@/lib/products'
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
  const sort = parseProductSort(params.get('orden'))
  const [categories, setCategories] = useState<Category[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchCategories().then(setCategories).catch(() => {})
  }, [])

  useEffect(() => {
    setLoading(true)
    setError(null)
    fetchActiveProducts(categorySlug, sort)
      .then((data) => setProducts(limit ? data.slice(0, limit) : data))
      .catch(() => setError('Error al cargar el catálogo.'))
      .finally(() => setLoading(false))
  }, [categorySlug, sort, limit])

  const activeCategory = categories.find((c) => c.slug === categorySlug)

  return (
    <div className="catalog">
      <div className="catalog-header">
        <h1>{title}</h1>
        {activeCategory && (
          <p className="muted">
            Categoría: <strong>{activeCategory.name}</strong>
          </p>
        )}
      </div>

      {showFilters && (
        <CatalogToolbar
          categories={categories}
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

      <div className="product-grid">
        {products.map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </div>
    </div>
  )
}
