import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useCart } from '@/context/CartContext'
import { formatPrice } from '@/lib/format'
import { fetchProductBySlug, getPrimaryImage } from '@/lib/products'
import type { Product } from '@/types/database'

export function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>()
  const { addItem } = useCart()
  const [product, setProduct] = useState<Product | null>(null)
  const [loading, setLoading] = useState(true)
  const [quantity, setQuantity] = useState(1)
  const [added, setAdded] = useState(false)

  useEffect(() => {
    if (!slug) return
    fetchProductBySlug(slug)
      .then(setProduct)
      .finally(() => setLoading(false))
  }, [slug])

  if (loading) return <div className="page"><p className="muted">Cargando…</p></div>
  if (!product) {
    return (
      <div className="page">
        <p>Producto no encontrado.</p>
        <Link to="/productos">← Volver al catálogo</Link>
      </div>
    )
  }

  const imageUrl = getPrimaryImage(product)
  const canAdd = product.stock > 0

  function handleAdd() {
    addItem(
      {
        productId: product!.id,
        name: product!.name,
        slug: product!.slug,
        price: product!.price,
        imageUrl,
        stock: product!.stock,
      },
      quantity
    )
    setAdded(true)
    setTimeout(() => setAdded(false), 2000)
  }

  return (
    <div className="page product-detail">
      <div className="product-detail-image">
        {imageUrl ? (
          <img src={imageUrl} alt={product.name} />
        ) : (
          <div className="product-card-placeholder">Sin imagen</div>
        )}
      </div>
      <div className="product-detail-info">
        <Link to="/productos" className="breadcrumb">← Catálogo</Link>
        <h1>{product.name}</h1>
        <p className="product-detail-price">{formatPrice(product.price)}</p>
        {product.description && <p className="product-detail-desc">{product.description}</p>}
        <p className="muted">Stock: {product.stock}</p>

        {canAdd ? (
          <div className="product-detail-actions">
            <label>
              Cantidad
              <input
                type="number"
                min={1}
                max={product.stock}
                value={quantity}
                onChange={(e) =>
                  setQuantity(Math.min(product.stock, Math.max(1, Number(e.target.value))))
                }
              />
            </label>
            <button type="button" className="btn btn-primary" onClick={handleAdd}>
              Agregar al carrito
            </button>
            {added && <span className="tag tag-ok">¡Agregado!</span>}
          </div>
        ) : (
          <span className="tag tag-muted">Agotado</span>
        )}
      </div>
    </div>
  )
}
