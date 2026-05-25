import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ProductCard } from '@/components/ProductCard'
import { fetchActiveProducts } from '@/lib/products'
import type { Product } from '@/types/database'

export function HomePage() {
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchActiveProducts()
      .then((data) => setProducts(data.slice(0, 4)))
      .catch(() => setError('No se pudieron cargar los productos. Revisa la conexión con Supabase.'))
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="page">
      <section className="hero">
        <h1>Bienvenido a Eluna</h1>
        <p>Tu tienda online. Descubre productos seleccionados con envío a todo Colombia.</p>
        <Link to="/productos" className="btn btn-primary">
          Ver catálogo
        </Link>
      </section>

      <section className="section">
        <div className="section-header">
          <h2>Destacados</h2>
          <Link to="/productos">Ver todos →</Link>
        </div>

        {loading && <p className="muted">Cargando productos…</p>}
        {error && <p className="error-text">{error}</p>}
        {!loading && !error && products.length === 0 && (
          <p className="muted">Aún no hay productos publicados.</p>
        )}

        <div className="product-grid">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      </section>
    </div>
  )
}
