import { Link } from 'react-router-dom'
import { formatPrice } from '@/lib/format'
import { getAvailableStock, getPrimaryImage, productHasSizes } from '@/lib/products'
import { catalogVariantHint } from '@/lib/variants'
import type { Product } from '@/types/database'

interface ProductCardProps {
  product: Product
}

export function ProductCard({ product }: ProductCardProps) {
  const imageUrl = getPrimaryImage(product)
  const stock = getAvailableStock(product)
  const variantHint = productHasSizes(product) ? catalogVariantHint(product) : null

  return (
    <article className="product-card">
      <Link to={`/productos/${product.slug}`} className="product-card-image">
        {imageUrl ? (
          <img src={imageUrl} alt={product.name} loading="lazy" />
        ) : (
          <div className="product-card-placeholder">Sin imagen</div>
        )}
      </Link>
      <div className="product-card-body">
        {product.categories && (
          <span className="product-card-category">{product.categories.name}</span>
        )}
        <Link to={`/productos/${product.slug}`}>
          <h3>{product.name}</h3>
        </Link>
        <p className="product-card-price">{formatPrice(product.price)}</p>
        {variantHint && (
          <p className="product-card-sizes muted small">Disponible: {variantHint}</p>
        )}
        {stock === 0 && <span className="tag tag-muted">Agotado</span>}
      </div>
    </article>
  )
}
