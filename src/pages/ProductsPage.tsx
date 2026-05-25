import { useEffect, useState } from 'react'
import { ProductCard } from '@/components/ProductCard'
import { fetchActiveProducts } from '@/lib/products'
import type { Product } from '@/types/database'

export function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchActiveProducts()
      .then(setProducts)
      .catch(() => setError('Error al cargar el catálogo.'))
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="page">
      <h1>Productos</h1>
      {loading && <p className="muted">Cargando…</p>}
      {error && <p className="error-text">{error}</p>}
      {!loading && !error && products.length === 0 && (
        <p className="muted">No hay productos disponibles por ahora.</p>
      )}
      <div className="product-grid">
        {products.map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </div>
    </div>
  )
}
