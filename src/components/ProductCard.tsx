import { Link } from 'react-router-dom'
import { ProductPrice } from '@/components/ProductPrice'
import { uniqueInStockColorSlugs } from '@/lib/catalogColors'
import { getAvailableStock, getPrimaryImage, productHasSizes } from '@/lib/products'
import { ColorFlowerBySlug } from '@/components/ColorFlower'
import type { CatalogColor } from '@/types/catalogColor'
import type { Product } from '@/types/database'

interface ProductCardProps {
  product: Product
  catalogColors?: CatalogColor[]
}

export function ProductCard({ product, catalogColors = [] }: ProductCardProps) {
  const imageUrl = getPrimaryImage(product)
  const stock = getAvailableStock(product)
  const colorSlugs = uniqueInStockColorSlugs(product)
  const showColorFlowers = colorSlugs.length > 0 && catalogColors.length > 0
  const showSizeOnly = productHasSizes(product) && !showColorFlowers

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
        <ProductPrice product={product} className="product-card-price" />
        {showColorFlowers && (
          <p className="product-card-colors" aria-label="Colores disponibles">
            {colorSlugs.map((slug) => (
              <ColorFlowerBySlug
                key={slug}
                slugOrName={slug}
                catalogColors={catalogColors}
                size="sm"
              />
            ))}
          </p>
        )}
        {showSizeOnly && (
          <p className="product-card-sizes muted small">Varias tallas disponibles</p>
        )}
        {stock === 0 && <span className="tag tag-muted">Agotado</span>}
      </div>
    </article>
  )
}
